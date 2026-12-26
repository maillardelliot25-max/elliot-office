package com.maillard.friday.agent;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Elliot's saved passwords and card details for Jarvis to fill in. Each value is encrypted with a key that lives in
 * the tablet's Android Keystore (it can't be copied off the device). Claude only ever sees the names, never the values.
 */
final class SecretVault {
    private static final String KEY_ALIAS = "jarvis_vault";
    private static final String PREFIX = "s:";

    private SecretVault() {}

    private static SharedPreferences sp(Context c) {
        return c.getSharedPreferences("jarvis_vault", Context.MODE_PRIVATE);
    }

    static List<String> names(Context c) {
        List<String> out = new ArrayList<>();
        for (String k : sp(c).getAll().keySet()) if (k.startsWith(PREFIX)) out.add(k.substring(PREFIX.length()));
        Collections.sort(out, String.CASE_INSENSITIVE_ORDER);
        return out;
    }

    static void save(Context c, String name, String value) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] sealed = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        String stored = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(sealed, Base64.NO_WRAP);
        sp(c).edit().putString(PREFIX + name.trim(), stored).apply();
    }

    /** The value, or null if there's no such name (or it can't be opened on this device). */
    static String get(Context c, String name) {
        String stored = sp(c).getString(PREFIX + name.trim(), null);
        if (stored == null) return null;
        try {
            String[] parts = stored.split(":", 2);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
            return new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }

    static void delete(Context c, String name) {
        sp(c).edit().remove(PREFIX + name.trim()).apply();
    }

    /** Find a saved name, ignoring case, so "gmail password" matches "Gmail password". */
    static String match(Context c, String name) {
        for (String n : names(c)) if (n.equalsIgnoreCase(name.trim())) return n;
        return null;
    }

    private static SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) return ((KeyStore.SecretKeyEntry) ks.getEntry(KEY_ALIAS, null)).getSecretKey();
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return gen.generateKey();
    }
}
