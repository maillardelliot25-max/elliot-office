package com.maillard.friday.agent;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.Log;
import android.view.Display;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Jarvis's hands on the tablet. Elliot turns it on in Accessibility settings and starts each task himself from
 * the Jarvis Agent screen. While a task runs, a bar at the top says what Jarvis is doing, with a Stop button.
 * Saved passwords and cards are filled in by name (Claude never sees them), each after Elliot taps Allow; Jarvis asks
 * before sending, buying, deleting or changing settings.
 */
public class TabletAgentService extends AccessibilityService implements AgentBrain.Hands, AgentBrain.Listener {
    static volatile TabletAgentService instance;
    static final String TAG = "JarvisAgent";
    /** Tests only (the debug build's TestHook): answer every Ask/Allow card with this instead of waiting for a tap. */
    static volatile String testAnswer;
    private static final int MAX_EDGE = 1280;      // screenshots sent at most 1280 px on the long edge
    private static final int MAX_ELEMENTS = 80;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final AtomicBoolean stop = new AtomicBoolean(), running = new AtomicBoolean();
    private final List<AccessibilityNodeInfo> lastElements = new ArrayList<>();
    private final List<String> filled = new ArrayList<>();   // secret values typed this task: hidden from Claude
    private boolean secretOnScreen;
    private float scale = 1f;                        // screenshot pixels = screen pixels * scale
    private WindowManager wm;
    private LinearLayout bar;
    private TextView barText;

    @Override
    protected void onServiceConnected() {
        instance = this;
        Log.i(TAG, "tablet control connected");
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
    }

    @Override
    public void onInterrupt() {
        // Android calls this to silence spoken feedback; it isn't a request to stop Jarvis's task.
    }

    @Override
    public void onDestroy() {
        stop.set(true);
        instance = null;
        main.post(this::hideBar);
        super.onDestroy();
    }

    static boolean isOn() {
        return instance != null;
    }

    boolean busy() {
        return running.get();
    }

    /** Start a task Elliot typed or said, with the brain he picked on the Jarvis Agent screen. */
    void start(String task) {
        start(task, null);
    }

    /** brain: null for the one Elliot picked; tests pass their own. */
    void start(String task, JarvisBrain chosen) {
        if (!running.compareAndSet(false, true)) return;
        Log.i(TAG, "task: " + task);
        stop.set(false);
        filled.clear();
        main.post(this::showBar);
        new Thread(() -> {
            try {
                (chosen != null ? chosen : brain()).run(task);
            } catch (Exception e) {
                finished("Something went wrong, sir: " + e.getMessage());
            } finally {
                running.set(false);
            }
        }, "jarvis-agent").start();
    }

    private JarvisBrain brain() {
        switch (AgentPrefs.brain(this)) {
            case "claude": return new AgentBrain(AgentPrefs.key(this), this, this);
            case "friday": return OpenAiBrain.friday(com.maillard.friday.PcLink.server(this), com.maillard.friday.PcLink.token(this), this, this);
            default: return OpenAiBrain.gemini(AgentPrefs.geminiKey(this), this, this);
        }
    }

    // ── Listener: what Elliot sees ─────────────────────────────────────────

    @Override
    public void status(String text) {
        Log.i(TAG, "status: " + text);
        main.post(() -> { if (barText != null) barText.setText("Jarvis: " + text); });
    }

    @Override
    public boolean stopped() {
        return stop.get();
    }

    @Override
    public void finished(String summary) {
        Log.i(TAG, "FINISHED: " + summary);
        AgentPrefs.saveLast(this, summary);
        main.post(() -> {
            if (barText != null) barText.setText("Jarvis: " + summary);
            main.postDelayed(this::hideBar, 8000);
        });
    }

    @Override
    public String ask(String question) {
        return prompt(question, true);
    }

    @Override
    public boolean confirm(String action) {
        return "yes".equals(prompt("May I do this, sir?\n" + action, false));
    }

    /** Show a card and wait for Elliot (or Stop). With typing: returns his answer; without: "yes" or null. */
    private String prompt(String message, boolean typing) {
        Log.i(TAG, (typing ? "ask: " : "confirm: ") + message.replace('\n', ' '));
        if (testAnswer != null) return typing ? testAnswer : ("yes".equals(testAnswer) ? "yes" : null);
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> answer = new AtomicReference<>();
        AtomicReference<View> card = new AtomicReference<>();
        main.post(() -> {
            float dp = getResources().getDisplayMetrics().density;
            LinearLayout box = column(dp);
            TextView t = label(message, 16, Color.WHITE);
            box.addView(t);
            EditText input = new EditText(this);
            if (typing) {
                input.setTextColor(Color.WHITE);
                input.setHintTextColor(0xFF9AA3B5);
                input.setHint("Your answer");
                box.addView(input);
            }
            LinearLayout row = new LinearLayout(this);
            row.setGravity(Gravity.END);
            Button yes = button(typing ? "Send" : "Allow", dp);
            Button no = button(typing ? "Skip" : "Don't", dp);
            yes.setOnClickListener(v -> { answer.set(typing ? input.getText().toString() : "yes"); done.countDown(); });
            no.setOnClickListener(v -> done.countDown());
            row.addView(no);
            row.addView(yes);
            box.addView(row);
            WindowManager.LayoutParams lp = overlayParams(typing);   // typing needs the keyboard, so it takes focus
            lp.width = Math.min(getResources().getDisplayMetrics().widthPixels - (int) (32 * dp), (int) (520 * dp));
            lp.gravity = Gravity.CENTER;
            wm.addView(box, lp);
            card.set(box);
        });
        try {
            while (!done.await(500, TimeUnit.MILLISECONDS)) if (stop.get()) break;
        } catch (InterruptedException ignored) {
        }
        main.post(() -> { if (card.get() != null) wm.removeView(card.get()); });
        return answer.get();
    }

    private void showBar() {
        if (bar != null) return;
        float dp = getResources().getDisplayMetrics().density;
        bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xF0121826);
        bg.setCornerRadius(22 * dp);
        bg.setStroke((int) (2 * dp), 0xFF3E91FF);
        bar.setBackground(bg);
        bar.setPadding((int) (16 * dp), (int) (6 * dp), (int) (6 * dp), (int) (6 * dp));
        barText = label("Jarvis: starting…", 14, Color.WHITE);
        barText.setMaxLines(2);
        bar.addView(barText, new LinearLayout.LayoutParams(0, -2, 1));
        Button stopBtn = button("Stop", dp);
        stopBtn.setOnClickListener(v -> { stop.set(true); status("stopping…"); });
        bar.addView(stopBtn);
        WindowManager.LayoutParams lp = overlayParams(false);
        lp.width = Math.min(getResources().getDisplayMetrics().widthPixels - (int) (32 * dp), (int) (640 * dp));
        lp.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        lp.y = (int) (8 * dp);
        wm.addView(bar, lp);
    }

    private void hideBar() {
        if (bar != null && !running.get()) {
            wm.removeView(bar);
            bar = null;
            barText = null;
        }
    }

    /** Hide Jarvis's own bar while looking or touching, so it's never in a screenshot or under a tap. */
    private void barVisible(boolean on) {
        CountDownLatch l = new CountDownLatch(1);
        main.post(() -> {
            if (bar != null) {
                bar.setVisibility(on ? View.VISIBLE : View.INVISIBLE);
                WindowManager.LayoutParams lp = (WindowManager.LayoutParams) bar.getLayoutParams();
                if (on) lp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;   // an invisible window still catches taps
                else lp.flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
                wm.updateViewLayout(bar, lp);
            }
            l.countDown();
        });
        try {
            l.await(1, TimeUnit.SECONDS);
            if (!on) Thread.sleep(120);
        } catch (InterruptedException ignored) {
        }
    }

    // ── Hands: seeing ──────────────────────────────────────────────────────

    @Override
    public AgentBrain.Screen look() throws Exception {
        Thread.sleep(700);   // let the last action settle
        barVisible(false);
        try {
            String jpeg = null;
            int w = 0, h = 0;
            Bitmap shot = screenshot();
            if (shot != null) {
                scale = Math.min(1f, MAX_EDGE / (float) Math.max(shot.getWidth(), shot.getHeight()));
                w = Math.round(shot.getWidth() * scale);
                h = Math.round(shot.getHeight() * scale);
                Bitmap small = Bitmap.createScaledBitmap(shot, w, h, true);
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                small.compress(Bitmap.CompressFormat.JPEG, 72, out);
                jpeg = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
                if (small != shot) small.recycle();
                shot.recycle();   // full-size screenshots are big: free them every step
            } else {
                Rect full = screenBounds();   // the whole screen, like a screenshot (bars included)
                int sw = full.width(), sh = full.height();
                scale = Math.min(1f, MAX_EDGE / (float) Math.max(sw, sh));
                w = Math.round(sw * scale);
                h = Math.round(sh * scale);
            }
            List<AccessibilityNodeInfo> roots = roots();
            for (int wait = 0; wait < 6 && !hasAppWindow(); wait++) {   // a screen is still opening: give it a moment
                Thread.sleep(400);
                roots = roots();
            }
            AccessibilityNodeInfo top = roots.isEmpty() ? null : roots.get(0);
            String app = top != null && top.getPackageName() != null ? top.getPackageName().toString() : "unknown";
            String items = elements(roots);
            if (secretOnScreen) {   // a private detail Jarvis filled is visible: Claude gets the item list only
                jpeg = null;
                items = "(Screenshot hidden while a private detail is on screen.)\n" + items;
            }
            return new AgentBrain.Screen(jpeg, w, h, items, app);
        } finally {
            barVisible(true);
        }
    }

    private Rect screenBounds() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) return wm.getMaximumWindowMetrics().getBounds();
        android.util.DisplayMetrics m = new android.util.DisplayMetrics();
        wm.getDefaultDisplay().getRealMetrics(m);
        return new Rect(0, 0, m.widthPixels, m.heightPixels);
    }

    private Bitmap screenshot() throws InterruptedException {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null;
        for (int attempt = 0; attempt < 3; attempt++) {
            CountDownLatch l = new CountDownLatch(1);
            AtomicReference<Bitmap> result = new AtomicReference<>();
            AtomicBoolean tooSoon = new AtomicBoolean();
            takeScreenshot(Display.DEFAULT_DISPLAY, getMainExecutor(), new TakeScreenshotCallback() {
                @Override
                public void onSuccess(ScreenshotResult r) {
                    Bitmap hw = Bitmap.wrapHardwareBuffer(r.getHardwareBuffer(), r.getColorSpace());
                    if (hw != null) result.set(hw.copy(Bitmap.Config.ARGB_8888, false));
                    r.getHardwareBuffer().close();
                    l.countDown();
                }

                @Override
                public void onFailure(int code) {
                    tooSoon.set(code == ERROR_TAKE_SCREENSHOT_INTERVAL_TIME_SHORT);
                    l.countDown();   // e.g. a banking app that blocks screenshots: Jarvis uses the item list only
                }
            });
            l.await(5, TimeUnit.SECONDS);
            if (result.get() != null || !tooSoon.get()) return result.get();
            Thread.sleep(400);
        }
        return null;
    }

    /**
     * Every window on screen except Jarvis's own: apps first (the active one first, so it names the screen), then
     * the keyboard, then system windows (status bar, notifications). Android sometimes reports no active window while
     * the screen changes, and a notification can briefly be "active", so apps are never pushed behind it.
     */
    private List<AccessibilityNodeInfo> roots() {
        List<AccessibilityNodeInfo> apps = new ArrayList<>(), keyboard = new ArrayList<>(), system = new ArrayList<>();
        for (android.view.accessibility.AccessibilityWindowInfo w : getWindows()) {
            int type = w.getType();
            if (type == android.view.accessibility.AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY) continue;
            AccessibilityNodeInfo r = w.getRoot();
            if (r == null || getPackageName().contentEquals(String.valueOf(r.getPackageName()))) continue;   // Jarvis's own
            if (type == android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION) {
                if (w.isActive() || w.isFocused()) apps.add(0, r); else apps.add(r);
            } else if (type == android.view.accessibility.AccessibilityWindowInfo.TYPE_INPUT_METHOD) {
                keyboard.add(r);
            } else {
                system.add(r);
            }
        }
        if (apps.isEmpty()) {   // no window list (rare): fall back to the active window
            AccessibilityNodeInfo active = getRootInActiveWindow();
            if (active != null && !getPackageName().contentEquals(String.valueOf(active.getPackageName()))) apps.add(active);
        }
        List<AccessibilityNodeInfo> out = new ArrayList<>(apps);
        out.addAll(keyboard);
        out.addAll(system);
        return out;
    }

    private String elements(List<AccessibilityNodeInfo> roots) {
        lastElements.clear();
        secretOnScreen = false;
        StringBuilder sb = new StringBuilder();
        for (AccessibilityNodeInfo r : roots) walk(r, sb);
        Log.i(TAG, "screen: " + roots.size() + " windows, " + lastElements.size() + " items");
        return sb.toString();
    }

    /** The text box to type into: the selected one, else the first text box on screen (which then gets selected). */
    private boolean hasAppWindow() {
        for (android.view.accessibility.AccessibilityWindowInfo w : getWindows()) {
            if (w.getType() == android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION && w.getRoot() != null
                    && !getPackageName().contentEquals(String.valueOf(w.getRoot().getPackageName()))) return true;
        }
        return false;
    }

    /** Like findTextBox, but waits up to 2 seconds for a screen that is still opening. */
    private AccessibilityNodeInfo textBox() {
        for (int attempt = 0; attempt < 5; attempt++) {
            AccessibilityNodeInfo box = findTextBox();
            if (box != null) return box;
            try {
                Thread.sleep(400);
            } catch (InterruptedException e) {
                return null;
            }
        }
        return null;
    }

    private AccessibilityNodeInfo findTextBox() {
        AccessibilityNodeInfo box = findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
        if (box != null && box.isEditable()) return box;
        for (AccessibilityNodeInfo r : roots()) {
            AccessibilityNodeInfo found = firstEditable(r);
            if (found != null) {
                found.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
                found.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                return found;
            }
        }
        return null;
    }

    private static AccessibilityNodeInfo firstEditable(AccessibilityNodeInfo n) {
        if (n == null) return null;
        if (n.isEditable() && n.isVisibleToUser()) return n;
        for (int i = 0; i < n.getChildCount(); i++) {
            AccessibilityNodeInfo f = firstEditable(n.getChild(i));
            if (f != null) return f;
        }
        return null;
    }

    private void walk(AccessibilityNodeInfo n, StringBuilder sb) {
        if (n == null || lastElements.size() >= MAX_ELEMENTS) return;
        if (n.isVisibleToUser()) {
            String label = labelOf(n);
            for (String secret : filled) {
                if (!secret.isEmpty() && label.contains(secret)) {
                    label = label.replace(secret, "•••• (private)");
                    secretOnScreen = true;
                }
            }
            boolean useful = n.isClickable() || n.isEditable() || n.isCheckable() || n.isScrollable() || !label.isEmpty();
            if (useful) {
                Rect r = new Rect();
                n.getBoundsInScreen(r);
                if (r.width() > 0 && r.height() > 0) {
                    lastElements.add(n);
                    String kind = n.isPassword() ? "password box" : n.isEditable() ? "text box"
                            : n.isCheckable() ? (n.isChecked() ? "on" : "off") : n.isScrollable() ? "scrollable"
                            : n.isClickable() ? "button" : "text";
                    sb.append(lastElements.size()).append(". ").append(kind)
                            .append(label.isEmpty() ? "" : ": \"" + clip(label) + "\"")
                            .append(" at (").append(Math.round(r.centerX() * scale)).append(",")
                            .append(Math.round(r.centerY() * scale)).append(")\n");
                }
            }
        }
        for (int i = 0; i < n.getChildCount(); i++) walk(n.getChild(i), sb);
    }

    private static String labelOf(AccessibilityNodeInfo n) {
        if (n.isPassword()) return "";
        CharSequence t = n.getText();
        if (t == null || t.length() == 0) t = n.getContentDescription();
        if ((t == null || t.length() == 0) && n.getHintText() != null) t = n.getHintText();
        return t == null ? "" : t.toString().replace('\n', ' ').trim();
    }

    private static String clip(String s) {
        return s.length() > 80 ? s.substring(0, 80) + "…" : s;
    }

    // ── Hands: touching ────────────────────────────────────────────────────

    @Override
    public String tap(int x, int y) {
        return gesture(path(x, y, x, y), 60) ? "Tapped (" + x + "," + y + ")." : "The tap didn't go through.";
    }

    @Override
    public String longPress(int x, int y) {
        return gesture(path(x, y, x, y), 900) ? "Held (" + x + "," + y + ")." : "The press didn't go through.";
    }

    @Override
    public String swipe(int x1, int y1, int x2, int y2, int ms) {
        return gesture(path(x1, y1, x2, y2), Math.max(100, Math.min(ms, 3000))) ? "Swiped." : "The swipe didn't go through.";
    }

    @Override
    public String tapElement(int n) {
        if (n < 1 || n > lastElements.size()) return "There's no item " + n + " on the last list.";
        AccessibilityNodeInfo node = lastElements.get(n - 1);
        if (node.isClickable() && node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return "Tapped item " + n + ".";
        Rect r = new Rect();
        node.getBoundsInScreen(r);
        return tap(Math.round(r.centerX() * scale), Math.round(r.centerY() * scale));
    }

    @Override
    public String type(String text, boolean submit) {
        AccessibilityNodeInfo box = textBox();
        if (box == null) return "There's no text box on this screen. Tap the box (or the search icon) first.";
        Bundle args = new Bundle();
        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
        if (!box.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) return "The box didn't accept the text.";
        if (submit) return "Typed. " + press("enter");
        return "Typed.";
    }

    @Override
    public String press(String key) {
        switch (key) {
            case "back": return performGlobalAction(GLOBAL_ACTION_BACK) ? "Pressed Back." : "Back didn't work.";
            case "home": return performGlobalAction(GLOBAL_ACTION_HOME) ? "Went to the home screen." : "Home didn't work.";
            case "recents": return performGlobalAction(GLOBAL_ACTION_RECENTS) ? "Opened recent apps." : "Recents didn't work.";
            case "notifications": return performGlobalAction(GLOBAL_ACTION_NOTIFICATIONS) ? "Opened notifications." : "Didn't work.";
            case "enter": {
                AccessibilityNodeInfo box = findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
                if (box != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                        && box.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.getId())) return "Pressed Enter.";
                return "Enter isn't available here; tap the send/search button instead.";
            }
            default: return "Unknown key " + key + ".";
        }
    }

    @Override
    public List<String> secretNames() {
        return SecretVault.names(this);
    }

    @Override
    public String fillSecret(String name) {
        String saved = SecretVault.match(this, name);
        if (saved == null) return "There's no saved detail called \"" + name + "\". Saved: " + String.join(", ", SecretVault.names(this));
        AccessibilityNodeInfo box = textBox();
        if (box == null) return "There's no text box on this screen. Tap the box first.";
        String where = whereAmI();
        if (!confirm("Fill your \"" + saved + "\" into " + where + "?")) return "Elliot didn't allow filling " + saved + " here.";
        String value = SecretVault.get(this, saved);
        if (value == null) return "That saved detail couldn't be opened on this tablet. Ask Elliot to save it again.";
        box.refresh();
        Bundle args = new Bundle();
        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value);
        if (!box.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) return "The box didn't accept it.";
        if (!filled.contains(value)) filled.add(value);
        return "Filled " + saved + ".";
    }

    /** The app's name and, in a browser, the web address: shown to Elliot before a private detail is filled in. */
    private String whereAmI() {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null || root.getPackageName() == null) return "this screen";
        String pkg = root.getPackageName().toString();
        String app = pkg;
        try {
            PackageManager pm = getPackageManager();
            app = pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString();
        } catch (PackageManager.NameNotFoundException ignored) {
        }
        if (app.equals(pkg)) {   // Android hides some apps' names: use the window's title instead
            for (android.view.accessibility.AccessibilityWindowInfo w : getWindows()) {
                if (w.getType() == android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION && w.getTitle() != null
                        && w.getRoot() != null && pkg.contentEquals(String.valueOf(w.getRoot().getPackageName()))) {
                    app = w.getTitle() + " (" + pkg + ")";
                    break;
                }
            }
        }
        String url = findUrl(root);
        return app + (url.isEmpty() ? "" : " (" + url + ")");
    }

    private static String findUrl(AccessibilityNodeInfo n) {
        if (n == null) return "";
        String id = n.getViewIdResourceName();
        if (id != null && (id.endsWith("url_bar") || id.endsWith("location_bar_edit_text") || id.endsWith("url_field"))
                && n.getText() != null) return n.getText().toString();
        for (int i = 0; i < n.getChildCount(); i++) {
            String u = findUrl(n.getChild(i));
            if (!u.isEmpty()) return u;
        }
        return "";
    }

    @Override
    public String openApp(String name) {
        PackageManager pm = getPackageManager();
        Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        String want = name.toLowerCase(Locale.ROOT).trim();
        ResolveInfo best = null;
        for (ResolveInfo ri : pm.queryIntentActivities(launcher, 0)) {
            String label = ri.loadLabel(pm).toString().toLowerCase(Locale.ROOT);
            if (label.equals(want)) { best = ri; break; }
            if (best == null && label.contains(want)) best = ri;
        }
        if (best == null) return "No app called \"" + name + "\" is installed.";
        Intent i = pm.getLaunchIntentForPackage(best.activityInfo.packageName);
        if (i == null) return "That app can't be opened directly.";
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(i);
        try {
            Thread.sleep(1500);   // give the app time to open before Jarvis looks
        } catch (InterruptedException ignored) {
        }
        return "Opened " + best.loadLabel(pm) + ".";
    }

    private Path path(int x1, int y1, int x2, int y2) {
        Path p = new Path();
        p.moveTo(Math.max(0, x1 / scale), Math.max(0, y1 / scale));
        p.lineTo(Math.max(0, x2 / scale), Math.max(0, y2 / scale));
        return p;
    }

    private boolean gesture(Path p, long ms) {
        barVisible(false);
        try {
            CountDownLatch l = new CountDownLatch(1);
            AtomicBoolean ok = new AtomicBoolean();
            GestureDescription g = new GestureDescription.Builder()
                    .addStroke(new GestureDescription.StrokeDescription(p, 0, ms)).build();
            boolean sent = dispatchGesture(g, new GestureResultCallback() {
                @Override public void onCompleted(GestureDescription d) { ok.set(true); l.countDown(); }
                @Override public void onCancelled(GestureDescription d) { l.countDown(); }
            }, main);
            if (!sent) return false;
            l.await(ms + 3000, TimeUnit.MILLISECONDS);
            return ok.get();
        } catch (InterruptedException e) {
            return false;
        } finally {
            barVisible(true);
        }
    }

    // ── Small view helpers ─────────────────────────────────────────────────

    private WindowManager.LayoutParams overlayParams(boolean focusable) {
        int flags = WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                | (focusable ? 0 : WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)
                | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL;
        return new WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY, flags, PixelFormat.TRANSLUCENT);
    }

    private LinearLayout column(float dp) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xF5121826);
        bg.setCornerRadius(24 * dp);
        bg.setStroke((int) (1 * dp), 0x33FFFFFF);
        box.setBackground(bg);
        int p = (int) (20 * dp);
        box.setPadding(p, p, p, (int) (12 * dp));
        return box;
    }

    private TextView label(String s, int sp, int color) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        return t;
    }

    private Button button(String s, float dp) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextColor(0xFF3E91FF);
        b.setBackgroundColor(Color.TRANSPARENT);
        b.setMinWidth((int) (72 * dp));
        return b;
    }
}
