package com.maillard.friday.agent;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Jarvis's brain through an OpenAI-style chat API: Google Gemini with a free key, or Friday on the PC (no key,
 * offline brains via Ollama). Same tools and rules as the Claude brain. Uses only HttpURLConnection and org.json,
 * which Android has built in.
 */
public final class OpenAiBrain implements JarvisBrain {
    public static final String GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/openai";
    static final String GEMINI_FALLBACK_MODEL = "gemini-2.5-flash";
    static final String FRIDAY_MODEL = "qwen3-vl:8b";   // sees screenshots; Friday swaps in a tool-calling brain if needed

    private final String base, key, label;
    private String model;
    private List<String> candidates = new ArrayList<>();   // Gemini models to fall back to, best first
    private final int readTimeoutMs;
    private final AgentBrain.Hands hands;
    private final AgentBrain.Listener listener;

    private OpenAiBrain(String base, String key, String model, String label, int readTimeoutMs,
                        AgentBrain.Hands hands, AgentBrain.Listener listener) {
        this.base = base.replaceAll("/+$", "");
        this.key = key;
        this.model = model;
        this.label = label;
        this.readTimeoutMs = readTimeoutMs;
        this.hands = hands;
        this.listener = listener;
    }

    /** Google Gemini with a free API key from aistudio.google.com/apikey. The newest Flash model is picked by itself. */
    public static OpenAiBrain gemini(String key, AgentBrain.Hands hands, AgentBrain.Listener listener) {
        return new OpenAiBrain(GEMINI_BASE, key, null, "Gemini", 120000, hands, listener);
    }

    /** Friday on the PC (e.g. http://192.168.1.20:8765) with its pairing code: no API key, nothing leaves home. */
    public static OpenAiBrain friday(String server, String pairingCode, AgentBrain.Hands hands, AgentBrain.Listener listener) {
        return new OpenAiBrain(server + "/v1", pairingCode, FRIDAY_MODEL, "Friday", 300000, hands, listener);
    }

    /** For tests: any OpenAI-style server. */
    static OpenAiBrain custom(String base, String key, String model, AgentBrain.Hands hands, AgentBrain.Listener listener) {
        return new OpenAiBrain(base, key, model, "test", 60000, hands, listener);
    }

    @Override
    public void run(String task) {
        try {
            if (model == null) {
                candidates = geminiModels();
                model = candidates.remove(0);
            }
            JSONArray messages = new JSONArray();
            messages.put(new JSONObject().put("role", "system").put("content", AgentBrain.SYSTEM));
            List<String> secrets = hands.secretNames();
            String intro = "Task from Elliot: " + task + "\n" + (secrets.isEmpty() ? "Saved secrets for fill_secret: none yet."
                    : "Saved secrets for fill_secret: " + String.join(", ", secrets) + ".");
            messages.put(screenMessage(intro, hands.look()));

            for (int step = 1; step <= AgentBrain.MAX_STEPS; step++) {
                if (listener.stopped()) { listener.finished("Stopped, sir."); return; }
                listener.status(step == 1 ? "Thinking…" : "Step " + step + "…");
                JSONObject reply = firstChat(messages, step == 1);
                JSONObject msg = reply.getJSONArray("choices").getJSONObject(0).getJSONObject("message");
                messages.put(msg);   // kept as it came (Gemini's thought signatures ride along in it)

                JSONArray calls = msg.optJSONArray("tool_calls");
                if (calls == null || calls.length() == 0) {
                    String text = msg.optString("content", "").trim();
                    listener.finished(text.isEmpty() || text.equals("null") ? "Done, sir." : text);
                    return;
                }
                for (int i = 0; i < calls.length(); i++) {
                    JSONObject call = calls.getJSONObject(i);
                    JSONObject fn = call.getJSONObject("function");
                    String name = fn.getString("name");
                    Map<String, Object> in;
                    try {
                        in = toMap(parseArgs(fn.opt("arguments")));
                    } catch (Exception bad) {   // a garbled call: tell the brain and let it try again
                        messages.put(new JSONObject().put("role", "tool").put("tool_call_id", call.optString("id", "call_" + i))
                                .put("content", "Those arguments weren't valid JSON. Call " + name + " again with valid arguments."));
                        continue;
                    }
                    if (name.equals("done")) { listener.finished(AgentBrain.str(in, "summary")); return; }
                    if (listener.stopped()) { listener.finished("Stopped, sir."); return; }
                    String outcome = AgentBrain.act(hands, listener, name, in);
                    messages.put(new JSONObject().put("role", "tool").put("tool_call_id", call.optString("id", "call_" + i))
                            .put("content", outcome));
                }
                // Tool results can't carry pictures in this API, so the fresh screen follows as a user message
                messages.put(screenMessage("Here is the screen after your actions.", hands.look()));
            }
            listener.finished("I stopped after " + AgentBrain.MAX_STEPS + " steps to be safe, sir. Tell me to carry on if needed.");
        } catch (Exception e) {
            listener.finished(friendly(e));
        }
    }

    private JSONObject screenMessage(String lead, AgentBrain.Screen s) throws Exception {
        JSONArray content = new JSONArray();
        content.put(new JSONObject().put("type", "text").put("text", lead + "\nScreen now (" + s.width + "x" + s.height
                + " px, app: " + s.app + "). On screen:\n" + (s.elements.isEmpty() ? "(nothing readable; use the screenshot)" : s.elements)));
        if (s.jpegBase64 != null) {
            content.put(new JSONObject().put("type", "image_url")
                    .put("image_url", new JSONObject().put("url", "data:image/jpeg;base64," + s.jpegBase64)));
        }
        return new JSONObject().put("role", "user").put("content", content);
    }

    /** On the first step, if this key can't use the picked Gemini model (no free quota, or not offered), try the next one. */
    private JSONObject firstChat(JSONArray messages, boolean first) throws Exception {
        while (true) {
            try {
                return chat(messages);
            } catch (HttpError e) {
                String m = e.getMessage() == null ? "" : e.getMessage().toLowerCase();
                boolean modelProblem = e.code == 404 || ((e.code == 429 || e.code == 403 || e.code == 400)
                        && (m.contains("limit: 0") || m.contains("not found") || m.contains("not supported") || m.contains("free tier")));
                if (!first || candidates.isEmpty() || !modelProblem) throw e;
                listener.status("trying another Gemini model…");
                model = candidates.remove(0);
            }
        }
    }

    private JSONObject chat(JSONArray messages) throws Exception {
        JSONObject body = new JSONObject().put("model", model).put("messages", messages)
                .put("tools", tools()).put("tool_choice", "auto").put("stream", false);
        return new JSONObject(post(base + "/chat/completions", body.toString()));
    }

    static JSONArray tools() throws Exception {
        JSONArray out = new JSONArray();
        for (AgentBrain.Spec t : AgentBrain.SPECS) {
            JSONObject params = new JSONObject().put("type", "object").put("properties", toJson(t.props))
                    .put("required", new JSONArray(t.required));
            out.put(new JSONObject().put("type", "function").put("function", new JSONObject()
                    .put("name", t.name).put("description", t.description).put("parameters", params)));
        }
        return out;
    }

    /** Gemini Flash models this key lists, newest first, stable before preview (Flash is on the free tier). */
    private List<String> geminiModels() {
        List<String> out = new ArrayList<>();
        try {
            JSONArray data = new JSONObject(get(base + "/models")).getJSONArray("data");
            Pattern p = Pattern.compile("gemini-(\\d+(?:\\.\\d+)?)-flash(-preview)?");
            List<double[]> rank = new ArrayList<>();
            List<String> ids = new ArrayList<>();
            for (int i = 0; i < data.length(); i++) {
                String id = data.getJSONObject(i).optString("id").replaceFirst("^models/", "");
                if (id.matches(".*(lite|image|tts|live|audio|embedding|thinking-exp).*")) continue;
                Matcher m = p.matcher(id);
                if (!m.matches()) continue;
                ids.add(id);
                rank.add(new double[]{Double.parseDouble(m.group(1)) - (m.group(2) != null ? 0.01 : 0), ids.size() - 1});
            }
            rank.sort((a, b) -> Double.compare(b[0], a[0]));
            for (double[] r : rank) out.add(ids.get((int) r[1]));
        } catch (Exception ignored) {
        }
        if (!out.contains(GEMINI_FALLBACK_MODEL)) out.add(GEMINI_FALLBACK_MODEL);
        return out;
    }

    private String post(String url, String json) throws Exception {
        HttpURLConnection con = open(url);
        con.setRequestMethod("POST");
        con.setDoOutput(true);
        byte[] data = json.getBytes(StandardCharsets.UTF_8);
        con.setFixedLengthStreamingMode(data.length);
        try (OutputStream out = con.getOutputStream()) {
            out.write(data);
        }
        return read(con);
    }

    private String get(String url) throws Exception {
        return read(open(url));
    }

    private HttpURLConnection open(String url) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(readTimeoutMs);
        con.setRequestProperty("Content-Type", "application/json");
        con.setRequestProperty("Authorization", "Bearer " + key);
        return con;
    }

    private String read(HttpURLConnection con) throws Exception {
        try {
            int code = con.getResponseCode();
            String text = slurp(code >= 400 ? con.getErrorStream() : con.getInputStream());
            if (code >= 400) throw new HttpError(code, text);
            return text;
        } finally {
            con.disconnect();
        }
    }

    private static String slurp(InputStream in) throws Exception {
        if (in == null) return "";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
        in.close();
        return out.toString("UTF-8");
    }

    static final class HttpError extends Exception {
        final int code;

        HttpError(int code, String body) {
            super(message(body));
            this.code = code;
        }

        private static String message(String body) {
            try {
                Object err = new JSONObject(body).opt("error");
                if (err instanceof JSONObject) return ((JSONObject) err).optString("message", body);
                if (err != null) return err.toString();
            } catch (Exception ignored) {
            }
            return body.length() > 300 ? body.substring(0, 300) : body;
        }
    }

    private String friendly(Exception e) {
        if (e instanceof HttpError) {
            int code = ((HttpError) e).code;
            if (code == 401 || code == 403) return label.equals("Friday")
                    ? "Friday on the PC didn't accept the pairing code, sir. Check it in the Jarvis app's setup screen."
                    : label + " didn't accept the key, sir. Check it on the Jarvis Agent screen.";
            if (code == 429) return label + "'s free limit is used up for now, sir. Try again in a minute, or switch brain.";
            return label + " had a problem, sir: " + e.getMessage();
        }
        if (e instanceof java.net.ConnectException || e instanceof java.net.UnknownHostException || e instanceof java.net.SocketTimeoutException)
            return label.equals("Friday") ? "I can't reach Friday on your PC, sir. Is the PC on, with Friday running?"
                    : "I can't reach " + label + ", sir. Is the tablet online?";
        return "Something went wrong, sir: " + e.getMessage();
    }

    // ── JSON helpers ───────────────────────────────────────────────────────

    private static JSONObject parseArgs(Object args) throws Exception {
        if (args instanceof JSONObject) return (JSONObject) args;
        String s = args == null ? "" : args.toString().trim();
        return s.isEmpty() ? new JSONObject() : new JSONObject(s);
    }

    private static Map<String, Object> toMap(JSONObject o) throws Exception {
        Map<String, Object> m = new HashMap<>();
        for (Iterator<String> it = o.keys(); it.hasNext(); ) {
            String k = it.next();
            Object v = o.get(k);
            m.put(k, v == JSONObject.NULL ? null : v);
        }
        return m;
    }

    @SuppressWarnings("unchecked")
    private static Object toJson(Object v) throws Exception {
        if (v instanceof Map) {
            JSONObject o = new JSONObject();
            for (Map.Entry<String, Object> e : ((Map<String, Object>) v).entrySet()) o.put(e.getKey(), toJson(e.getValue()));
            return o;
        }
        if (v instanceof List) {
            JSONArray a = new JSONArray();
            for (Object x : (List<Object>) v) a.put(toJson(x));
            return a;
        }
        return v;
    }
}
