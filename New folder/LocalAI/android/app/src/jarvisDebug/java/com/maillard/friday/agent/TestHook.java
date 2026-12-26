package com.maillard.friday.agent;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/**
 * Debug build only: the emulator test (.github/workflows/android-agent-test.yml) starts a task with a scripted brain
 * on the test machine, answers Allow automatically, and saves a test secret to check it never reaches the brain.
 */
public class TestHook extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        TabletAgentService service = TabletAgentService.instance;
        if (service == null) {
            Log.e(TabletAgentService.TAG, "TEST: tablet control isn't connected");
            return;
        }
        try {
            SecretVault.save(context, "Test secret", "S3cr3t-Value-42");
        } catch (Exception e) {
            Log.e(TabletAgentService.TAG, "TEST: couldn't save the test secret: " + e);
        }
        TabletAgentService.testAnswer = intent.getStringExtra("answer");
        String base = intent.getStringExtra("base"), task = intent.getStringExtra("task");
        Log.i(TabletAgentService.TAG, "TEST: starting with brain at " + base);
        service.start(task, OpenAiBrain.custom(base, "test-key", "mock", service, service));
    }
}
