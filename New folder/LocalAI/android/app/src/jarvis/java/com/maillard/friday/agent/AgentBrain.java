package com.maillard.friday.agent;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.JsonValue;
import com.anthropic.models.beta.AnthropicBeta;
import com.anthropic.models.beta.messages.BetaBase64ImageSource;
import com.anthropic.models.beta.messages.BetaContentBlock;
import com.anthropic.models.beta.messages.BetaContentBlockParam;
import com.anthropic.models.beta.messages.BetaImageBlockParam;
import com.anthropic.models.beta.messages.BetaMessage;
import com.anthropic.models.beta.messages.BetaMessageParam;
import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.anthropic.models.beta.messages.BetaStopReason;
import com.anthropic.models.beta.messages.BetaTextBlockParam;
import com.anthropic.models.beta.messages.BetaTool;
import com.anthropic.models.beta.messages.BetaToolResultBlockParam;
import com.anthropic.models.beta.messages.BetaToolUseBlock;
import com.anthropic.models.beta.messages.MessageCreateParams;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Jarvis's brain on the tablet: Claude decides each step from a screenshot and the list of things on screen,
 * and the tablet (Hands) carries it out. No PC needed: it calls the Claude API directly with Elliot's key.
 * Pure Java (no Android classes) so it can be compiled and tested off the tablet.
 */
public final class AgentBrain implements JarvisBrain {

    /** What the tablet can do. Implemented by the accessibility service. */
    public interface Hands {
        Screen look() throws Exception;                 // screenshot + elements, after the last action settled
        String tap(int x, int y);
        String tapElement(int n);
        String longPress(int x, int y);
        String swipe(int x1, int y1, int x2, int y2, int ms);
        String type(String text, boolean submit);       // into the focused box; refuses password boxes
        String press(String key);                       // back, home, recents, notifications, enter
        String openApp(String name);
        List<String> secretNames();                     // names of Elliot's saved passwords/cards (never the values)
        String fillSecret(String name);                 // types a saved value into the selected box, after Elliot allows it
    }

    /** What Jarvis can ask Elliot, and how it reports progress. */
    public interface Listener {
        void status(String text);
        String ask(String question);                    // blocks until Elliot answers (null = no answer)
        boolean confirm(String action);                 // blocks until Elliot taps Allow or Stop
        boolean stopped();                              // Elliot pressed Stop
        void finished(String summary);
    }

    /** One look at the screen: JPEG (base64) at width x height, plus numbered elements in the same pixels. */
    public static final class Screen {
        public final String jpegBase64, elements, app;
        public final int width, height;

        public Screen(String jpegBase64, int width, int height, String elements, String app) {
            this.jpegBase64 = jpegBase64;
            this.width = width;
            this.height = height;
            this.elements = elements;
            this.app = app;
        }
    }

    static final String MODEL = "claude-opus-5-6";
    static final int MAX_STEPS = 40;

    static final String SYSTEM = String.join("\n",
            "You are Jarvis, Elliot's personal assistant, and you operate his Samsung Galaxy Tab for him with tools.",
            "Every tool result ends with the screen after your actions: a screenshot (its size in pixels is given) and",
            "a numbered list of what is on screen with the centre of each item in the same pixels. Use tap_element when",
            "the item is in the list; otherwise tap pixel coordinates measured on the screenshot.",
            "Work step by step and check the screenshot after each action. Use open_app to start apps.",
            "Rules you always follow:",
            "- For passwords, PINs, card numbers, expiry dates, security codes and other private details, tap the box and use fill_secret with one of Elliot's saved names: you never see the values. If no saved name fits, ask_user. Never write a secret into a message, note or any other box than the one it belongs in.",
            "- Before anything that sends a message or email, posts, buys, pays, books, deletes, or changes account, privacy or security settings, call confirm with exactly what you are about to do, and only go ahead if it is approved.",
            "- Only fill secrets into the real app or website they belong to. If a page looks fake or unexpected, stop and tell Elliot.",
            "- If the request is unclear or you need a choice from Elliot, call ask_user.",
            "- Stay on the task Elliot gave. Don't open or read unrelated private content.",
            "- When the task is finished, or can't be done, call done with a short summary addressed to Elliot as \"sir\".");

    private final AnthropicClient client;
    private final Hands hands;
    private final Listener listener;

    public AgentBrain(String apiKey, Hands hands, Listener listener) {
        this(apiKey, null, hands, listener);
    }

    /** baseUrl: null for the Claude API itself; another address only for tests. */
    AgentBrain(String apiKey, String baseUrl, Hands hands, Listener listener) {
        AnthropicOkHttpClient.Builder b = AnthropicOkHttpClient.builder().apiKey(apiKey);
        if (baseUrl != null) b.baseUrl(baseUrl);
        this.client = b.build();
        this.hands = hands;
        this.listener = listener;
    }

    /** Carry out one task. Returns when done, stopped, refused or out of steps. Call off the main thread. */
    public void run(String task) {
        List<BetaMessageParam> messages = new ArrayList<>();
        try {
            Screen first = hands.look();
            List<BetaContentBlockParam> opening = new ArrayList<>();
            opening.add(text("Task from Elliot: " + task));
            List<String> secrets = hands.secretNames();
            opening.add(text(secrets.isEmpty() ? "Saved secrets for fill_secret: none yet."
                    : "Saved secrets for fill_secret: " + String.join(", ", secrets) + "."));
            opening.addAll(screenBlocks(first));
            messages.add(BetaMessageParam.ofUserOfContentBlockParams(opening));

            for (int step = 1; step <= MAX_STEPS; step++) {
                if (listener.stopped()) { listener.finished("Stopped, sir."); return; }
                listener.status(step == 1 ? "Thinking…" : "Step " + step + "…");
                BetaMessage reply = client.beta().messages().create(request(messages));
                messages.add(reply.toParam());   // append unchanged: keeps Claude's thinking valid

                BetaStopReason why = reply.stopReason().orElse(BetaStopReason.END_TURN);
                if (why.equals(BetaStopReason.REFUSAL)) { listener.finished("Claude declined this task, sir."); return; }
                if (why.equals(BetaStopReason.PAUSE_TURN)) continue;
                if (!why.equals(BetaStopReason.TOOL_USE)) {
                    listener.finished(textOf(reply).isEmpty() ? "Done, sir." : textOf(reply));
                    return;
                }

                List<BetaContentBlockParam> results = new ArrayList<>();
                List<BetaToolUseBlock> uses = new ArrayList<>();
                for (BetaContentBlock block : reply.content()) block.toolUse().ifPresent(uses::add);
                for (int i = 0; i < uses.size(); i++) {
                    BetaToolUseBlock use = uses.get(i);
                    Map<?, ?> in = use._input().convert(Map.class);
                    if (use.name().equals("done")) { listener.finished(str(in, "summary")); return; }
                    if (listener.stopped()) { listener.finished("Stopped, sir."); return; }
                    String outcome = act(use.name(), in);
                    boolean last = i == uses.size() - 1;
                    List<BetaToolResultBlockParam.Content.Block> parts = new ArrayList<>();
                    parts.add(BetaToolResultBlockParam.Content.Block.ofText(text(outcome).asText()));
                    if (last) {   // one fresh look at the screen after the whole batch of actions
                        for (BetaContentBlockParam b : screenBlocks(hands.look())) {
                            b.text().ifPresent(t -> parts.add(BetaToolResultBlockParam.Content.Block.ofText(t)));
                            b.image().ifPresent(img -> parts.add(BetaToolResultBlockParam.Content.Block.ofImage(img)));
                        }
                    }
                    results.add(BetaContentBlockParam.ofToolResult(BetaToolResultBlockParam.builder()
                            .toolUseId(use.id()).contentOfBlocks(parts).build()));
                }
                messages.add(BetaMessageParam.ofUserOfContentBlockParams(results));
            }
            listener.finished("I stopped after " + MAX_STEPS + " steps to be safe, sir. Tell me to carry on if needed.");
        } catch (Exception e) {
            listener.finished("Something went wrong, sir: " + e.getMessage());
        }
    }

    private MessageCreateParams request(List<BetaMessageParam> messages) {
        MessageCreateParams.Builder b = MessageCreateParams.builder()
                .model(MODEL)
                .maxTokens(16000L)
                .system(SYSTEM)
                .outputConfig(BetaOutputConfig.builder().effort(BetaOutputConfig.Effort.MEDIUM).build())
                .fallbacksDefault()   // if Claude's safety check refuses, the API retries on a fallback model
                .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
                .messages(messages);
        for (BetaTool t : TOOLS) b.addTool(t);
        return b.build();
    }

    String act(String name, Map<?, ?> in) {
        return act(hands, listener, name, in);
    }

    /** Run one action on the tablet and say how it went. Shared by every brain. */
    static String act(Hands hands, Listener listener, String name, Map<?, ?> in) {
        try {
            switch (name) {
                case "tap": return hands.tap(num(in, "x"), num(in, "y"));
                case "tap_element": return hands.tapElement(num(in, "n"));
                case "long_press": return hands.longPress(num(in, "x"), num(in, "y"));
                case "swipe": return hands.swipe(num(in, "x1"), num(in, "y1"), num(in, "x2"), num(in, "y2"),
                        in.containsKey("duration_ms") ? num(in, "duration_ms") : 300);
                case "type_text": return hands.type(str(in, "text"), Boolean.TRUE.equals(in.get("submit")));
                case "press": return hands.press(str(in, "key"));
                case "open_app": return hands.openApp(str(in, "name"));
                case "fill_secret": return hands.fillSecret(str(in, "name"));
                case "wait": {
                    double s = Math.min(10, Math.max(0.5, ((Number) in.get("seconds")).doubleValue()));
                    Thread.sleep((long) (s * 1000));
                    return "Waited " + s + " s.";
                }
                case "ask_user": {
                    String a = listener.ask(str(in, "question"));
                    return a == null || a.isEmpty() ? "Elliot didn't answer." : "Elliot says: " + a;
                }
                case "confirm":
                    return listener.confirm(str(in, "action")) ? "Approved by Elliot: go ahead." : "Declined by Elliot: don't do it.";
                default: return "Unknown tool " + name;
            }
        } catch (Exception e) {
            return "That didn't work: " + e.getMessage();
        }
    }

    private static List<BetaContentBlockParam> screenBlocks(Screen s) {
        List<BetaContentBlockParam> out = new ArrayList<>();
        out.add(text("Screen now (" + s.width + "x" + s.height + " px, app: " + s.app + "). On screen:\n"
                + (s.elements.isEmpty() ? "(nothing readable; use the screenshot)" : s.elements)));
        if (s.jpegBase64 == null) return out;   // the app blocks screenshots: the item list has to do
        out.add(BetaContentBlockParam.ofImage(BetaImageBlockParam.builder()
                .source(BetaBase64ImageSource.builder()
                        .mediaType(BetaBase64ImageSource.MediaType.IMAGE_JPEG)
                        .data(s.jpegBase64).build())
                .build()));
        return out;
    }

    private static BetaContentBlockParam text(String t) {
        return BetaContentBlockParam.ofText(BetaTextBlockParam.builder().text(t).build());
    }

    private static String textOf(BetaMessage m) {
        StringBuilder sb = new StringBuilder();
        for (BetaContentBlock b : m.content()) b.text().ifPresent(t -> sb.append(t.text()));
        return sb.toString().trim();
    }

    static int num(Map<?, ?> in, String k) {
        return ((Number) in.get(k)).intValue();
    }

    static String str(Map<?, ?> in, String k) {
        Object v = in.get(k);
        return v == null ? "" : v.toString();
    }

    /** A tool in a neutral form, turned into Claude's or the OpenAI-style format by each brain. */
    static final class Spec {
        final String name, description;
        final Map<String, Object> props;
        final List<String> required;

        Spec(String name, String description, Map<String, Object> props, List<String> required) {
            this.name = name;
            this.description = description;
            this.props = props;
            this.required = required;
        }
    }

    private static Spec tool(String name, String description, Map<String, Object> props, List<String> required) {
        return new Spec(name, description, props, required);
    }

    private static BetaTool toClaude(Spec t) {
        String name = t.name, description = t.description;
        Map<String, Object> props = t.props;
        List<String> required = t.required;
        return BetaTool.builder().name(name).description(description)
                .inputSchema(BetaTool.InputSchema.builder()
                        .properties(JsonValue.from(props))
                        .required(required).build())
                .build();
    }

    private static final Map<String, Object> INT = Map.of("type", "integer");

    static final List<Spec> SPECS = List.of(
            tool("tap", "Tap a point on the screen, in screenshot pixels.", Map.of("x", INT, "y", INT), List.of("x", "y")),
            tool("tap_element", "Tap a numbered item from the on-screen list.", Map.of("n", INT), List.of("n")),
            tool("long_press", "Press and hold a point (screenshot pixels).", Map.of("x", INT, "y", INT), List.of("x", "y")),
            tool("swipe", "Swipe from one point to another (screenshot pixels), e.g. to scroll. Swipe up to scroll down.",
                    Map.of("x1", INT, "y1", INT, "x2", INT, "y2", INT, "duration_ms", INT), List.of("x1", "y1", "x2", "y2")),
            tool("type_text", "Type text into the selected text box, replacing what is in it (tap the box first). Set submit to press Enter after.",
                    Map.of("text", Map.of("type", "string"), "submit", Map.of("type", "boolean")), List.of("text")),
            tool("press", "Press a system button.", Map.of("key", Map.of("type", "string",
                    "enum", List.of("back", "home", "recents", "notifications", "enter"))), List.of("key")),
            tool("open_app", "Open an installed app by its name, e.g. \"Gmail\" or \"Settings\".",
                    Map.of("name", Map.of("type", "string")), List.of("name")),
            tool("fill_secret", "Type one of Elliot's saved passwords or card details into the selected box (tap the box first). "
                    + "Give its saved name exactly; you never see the value. Elliot approves each fill.",
                    Map.of("name", Map.of("type", "string")), List.of("name")),
            tool("wait", "Wait for something to load (0.5-10 seconds).", Map.of("seconds", Map.of("type", "number")), List.of("seconds")),
            tool("ask_user", "Ask Elliot a question and wait for his answer.", Map.of("question", Map.of("type", "string")), List.of("question")),
            tool("confirm", "Ask Elliot to approve an action before you do it (sending, posting, buying, deleting, changing settings).",
                    Map.of("action", Map.of("type", "string")), List.of("action")),
            tool("done", "Finish the task with a short summary for Elliot.", Map.of("summary", Map.of("type", "string")), List.of("summary")));

    static final List<BetaTool> TOOLS = SPECS.stream().map(AgentBrain::toClaude).collect(java.util.stream.Collectors.toList());
}
