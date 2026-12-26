package com.maillard.friday.agent;

import android.content.Context;
import android.content.SharedPreferences;

/** The tablet agent's own settings: your Claude API key (kept in the app's private storage) and the last result. */
final class AgentPrefs {
    private AgentPrefs() {}

    private static SharedPreferences sp(Context c) {
        return c.getSharedPreferences("jarvis_agent", Context.MODE_PRIVATE);
    }

    static String key(Context c) {
        return sp(c).getString("api_key", "");
    }

    static void saveKey(Context c, String key) {
        sp(c).edit().putString("api_key", key.trim()).apply();
    }

    /** "gemini" (free key), "claude" (paid key) or "friday" (the PC, no key). */
    static String brain(Context c) {
        return sp(c).getString("brain", "gemini");
    }

    static void saveBrain(Context c, String brain) {
        sp(c).edit().putString("brain", brain).apply();
    }

    static String geminiKey(Context c) {
        return sp(c).getString("gemini_key", "");
    }

    static void saveGeminiKey(Context c, String key) {
        sp(c).edit().putString("gemini_key", key.trim()).apply();
    }

    static String last(Context c) {
        return sp(c).getString("last", "");
    }

    static void saveLast(Context c, String text) {
        sp(c).edit().putString("last", text).apply();
    }
}
