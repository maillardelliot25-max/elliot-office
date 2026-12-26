package com.maillard.friday.agent;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.maillard.friday.R;

import java.util.ArrayList;

/**
 * Jarvis Agent: tell Jarvis what to do on this tablet (type or say it) and it does it with Claude as its brain.
 * Works with no PC: it uses your own Claude API key. You start every task; a Stop bar stays on screen meanwhile.
 */
public class AgentActivity extends Activity {
    private static final int VOICE = 7;
    private EditText key, geminiKey, task, secretName, secretValue;
    private android.widget.RadioGroup brains;
    private LinearLayout secretList;
    private TextView controlStatus, last;
    private float dp;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        dp = getResources().getDisplayMetrics().density;
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (22 * dp);
        col.setPadding(pad, pad, pad, pad);

        col.addView(text("Jarvis Agent", 28, R.color.accent, true));
        col.addView(text("Tell Jarvis what to do on this tablet and he'll do it: open apps, tap, type and scroll, step by step. "
                + "He can fill in your saved passwords and cards (you tap Allow each time), asks before "
                + "sending, buying, deleting or changing settings, and you can press Stop at any time.", 15, R.color.dim, false));

        col.addView(heading("1. Jarvis's brain"));
        col.addView(text("Pick what Jarvis thinks with. Keys stay on this tablet. While a task runs, screenshots of the tablet go "
                + "to the brain you pick (with Friday they stay at home).", 14, R.color.dim, false));
        brains = new android.widget.RadioGroup(this);
        String[][] choices = {
                {"gemini", "Gemini: free key, no PC needed"},
                {"claude", "Claude: paid key, the smartest, no PC needed"},
                {"friday", "Friday on my PC: no key, private (the PC must be on)"}};
        for (int i = 0; i < choices.length; i++) {
            android.widget.RadioButton rb = new android.widget.RadioButton(this);
            rb.setId(i + 1);
            rb.setText(choices[i][1]);
            rb.setTextColor(getColor(R.color.text));
            rb.setTag(choices[i][0]);
            brains.addView(rb);
            if (choices[i][0].equals(AgentPrefs.brain(this))) rb.setChecked(true);
        }
        brains.setOnCheckedChangeListener((g, id) -> {
            AgentPrefs.saveBrain(this, (String) g.findViewById(id).getTag());
            last.setText("Brain: " + ((android.widget.RadioButton) g.findViewById(id)).getText());
        });
        col.addView(brains);

        col.addView(text("Gemini key (free): aistudio.google.com/apikey → Create API key. Google's free tier may use what it "
                + "sees to improve its products.", 14, R.color.dim, false));
        geminiKey = field("AIza…", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        if (!AgentPrefs.geminiKey(this).isEmpty()) geminiKey.setHint("Saved ✓ (paste a new key to replace it)");
        col.addView(geminiKey);
        col.addView(button("Save Gemini key", v -> saveGeminiKey()));

        col.addView(text("Claude key (paid): console.anthropic.com → API keys.", 14, R.color.dim, false));
        key = field("sk-ant-…", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        if (!AgentPrefs.key(this).isEmpty()) key.setHint("Saved ✓ (paste a new key to replace it)");
        col.addView(key);
        col.addView(button("Save Claude key", v -> saveKey()));

        col.addView(text("Friday on my PC uses the PC address and pairing code from the Jarvis app's main screen. "
                + "It thinks with the PC's offline brain, so it's slower and makes more mistakes on long tasks.", 14, R.color.dim, false));

        col.addView(heading("2. Let Jarvis use the tablet"));
        col.addView(text("Accessibility → Installed apps → Jarvis Agent → On. If Android says it's a restricted setting: "
                + "Settings → Apps → Jarvis → ⋮ (top right) → Allow restricted settings, then try again.", 14, R.color.dim, false));
        col.addView(button("Open Accessibility settings", v -> {
            try {
                startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
            } catch (ActivityNotFoundException ignored) {
            }
        }));
        controlStatus = text("", 14, R.color.dim, false);
        col.addView(controlStatus);

        col.addView(heading("3. Passwords and cards (optional)"));
        col.addView(text("Save details Jarvis may fill in for you, e.g. \"Gmail password\", \"Visa card number\", \"Visa expiry\", "
                + "\"Visa security code\". They're encrypted on this tablet; the brain only sees the names, never the values. "
                + "Jarvis shows you the app and website and waits for Allow before each fill.", 14, R.color.dim, false));
        secretName = field("Name, e.g. Gmail password", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        secretValue = field("The password or card detail", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        col.addView(secretName);
        col.addView(secretValue);
        col.addView(button("Save detail", v -> saveSecret()));
        secretList = new LinearLayout(this);
        secretList.setOrientation(LinearLayout.VERTICAL);
        col.addView(secretList);

        col.addView(heading("4. What should Jarvis do?"));
        task = field("e.g. Open Gmail and draft a reply to the latest email from Sam", InputType.TYPE_CLASS_TEXT
                | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        task.setSingleLine(false);
        task.setMinLines(2);
        col.addView(task);
        LinearLayout row = new LinearLayout(this);
        row.addView(button("Speak", v -> listen()), new LinearLayout.LayoutParams(0, -2, 1));
        row.addView(button("Start", v -> startTask()), new LinearLayout.LayoutParams(0, -2, 1));
        col.addView(row);
        last = text("", 14, R.color.text, false);
        col.addView(last);

        ScrollView scroll = new ScrollView(this);
        scroll.addView(col);
        setContentView(scroll);
    }

    @Override
    protected void onResume() {
        super.onResume();
        controlStatus.setText(TabletAgentService.isOn() ? "✓ Jarvis can use the tablet." : "Tablet control is off.");
        String l = AgentPrefs.last(this);
        last.setText(l.isEmpty() ? "" : "Last result: " + l);
        showSecrets();
    }

    private void saveSecret() {
        String name = secretName.getText().toString().trim(), value = secretValue.getText().toString();
        if (name.isEmpty() || value.isEmpty()) { last.setText("Give the detail a name and a value."); return; }
        try {
            SecretVault.save(this, name, value);
            secretName.setText("");
            secretValue.setText("");
            last.setText("Saved \"" + name + "\".");
            showSecrets();
        } catch (Exception e) {
            last.setText("Couldn't save it: " + e.getMessage());
        }
    }

    private void showSecrets() {
        secretList.removeAllViews();
        for (String name : SecretVault.names(this)) {
            LinearLayout row = new LinearLayout(this);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.addView(text("• " + name, 15, R.color.text, false), new LinearLayout.LayoutParams(0, -2, 1));
            Button del = new Button(this);
            del.setText("Delete");
            del.setAllCaps(false);
            del.setOnClickListener(v -> { SecretVault.delete(this, name); showSecrets(); });
            row.addView(del);
            secretList.addView(row);
        }
    }

    private void saveGeminiKey() {
        String k = geminiKey.getText().toString().trim();
        if (k.length() < 20) { last.setText("That doesn't look like a Gemini key (they start with AIza)."); return; }
        AgentPrefs.saveGeminiKey(this, k);
        geminiKey.setText("");
        geminiKey.setHint("Saved ✓ (paste a new key to replace it)");
        last.setText("Gemini key saved.");
    }

    private void saveKey() {
        String k = key.getText().toString().trim();
        if (!k.startsWith("sk-ant-")) {
            last.setText("That doesn't look like a Claude key (they start with sk-ant-).");
            return;
        }
        AgentPrefs.saveKey(this, k);
        key.setText("");
        key.setHint("Saved ✓ (paste a new key to replace it)");
        last.setText("Key saved.");
    }

    private void startTask() {
        String t = task.getText().toString().trim();
        if (t.isEmpty()) { last.setText("Type or say what Jarvis should do."); return; }
        String brain = AgentPrefs.brain(this);
        if (brain.equals("gemini") && AgentPrefs.geminiKey(this).isEmpty()) { last.setText("Save your free Gemini key first (step 1)."); return; }
        if (brain.equals("claude") && AgentPrefs.key(this).isEmpty()) { last.setText("Save your Claude key first (step 1)."); return; }
        if (brain.equals("friday") && !com.maillard.friday.PcLink.configured(this)) {
            last.setText("Connect the Jarvis app to your PC first (its main screen), or pick another brain.");
            return;
        }
        TabletAgentService service = TabletAgentService.instance;
        if (service == null) { last.setText("Turn on tablet control first (step 2)."); return; }
        if (service.busy()) { last.setText("Jarvis is already working on a task. Press Stop on the bar first."); return; }
        service.start(t);
        moveTaskToBack(true);   // get out of the way so Jarvis sees and uses the tablet
    }

    private void listen() {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_PROMPT, "What should Jarvis do?");
        try {
            startActivityForResult(i, VOICE);
        } catch (ActivityNotFoundException e) {
            last.setText("Voice typing isn't available on this tablet; type the task instead.");
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != VOICE || result != RESULT_OK || data == null) return;
        ArrayList<String> said = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        if (said != null && !said.isEmpty()) task.setText(said.get(0));
    }

    // ── Small view helpers (same look as the setup screen) ────────────────

    private TextView text(String s, int sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(getColor(color));
        if (bold) t.setTypeface(t.getTypeface(), android.graphics.Typeface.BOLD);
        t.setPadding(0, (int) (4 * dp), 0, (int) (4 * dp));
        return t;
    }

    private TextView heading(String s) {
        TextView t = text(s, 18, R.color.text, true);
        t.setPadding(0, (int) (22 * dp), 0, (int) (4 * dp));
        return t;
    }

    private EditText field(String hint, int inputType) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setInputType(inputType);
        e.setTextColor(getColor(R.color.text));
        e.setHintTextColor(getColor(R.color.dim));
        e.setBackgroundResource(R.drawable.field);
        int p = (int) (14 * dp);
        e.setPadding(p, p, p, p);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.topMargin = (int) (10 * dp);
        e.setLayoutParams(lp);
        return e;
    }

    private Button button(String label, View.OnClickListener click) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setGravity(Gravity.CENTER);
        b.setOnClickListener(click);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.topMargin = (int) (10 * dp);
        b.setLayoutParams(lp);
        return b;
    }
}
