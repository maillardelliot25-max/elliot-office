package com.maillard.friday;

import android.content.Context;

/**
 * Lets the Jarvis Agent use Friday on the PC as its brain, with the PC address and pairing code already set up on
 * the Jarvis app's main screen. Finds the PC on whichever link works (home Wi-Fi, USB, hotspot, Tailscale).
 * Call off the main thread.
 */
public final class PcLink {
    private PcLink() {}

    public static boolean configured(Context c) {
        return Prefs.configured(c);
    }

    public static String token(Context c) {
        return Prefs.token(c);
    }

    /** An address where Friday answers right now, or the saved one if none does. */
    public static String server(Context c) {
        String saved = Prefs.server(c);
        if (Discovery.reachable(saved)) return saved;
        for (String s : Prefs.known(c)) if (!s.equals(saved) && Discovery.reachable(s)) return useIt(c, s);
        String found = Discovery.find();
        return found != null ? useIt(c, found) : saved;
    }

    private static String useIt(Context c, String s) {
        Prefs.useServer(c, s);
        return s;
    }
}
