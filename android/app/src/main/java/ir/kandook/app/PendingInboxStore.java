package ir.kandook.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.provider.Telephony;

import org.json.JSONArray;

/** Shared storage for SMS messages received while the web view is closed. */
final class PendingInboxStore {
    static final String ACTION_SMS_RECEIVED = "ir.kandook.app.SMS_RECEIVED";
    private static final String PREFS = "yarmak_pending_inbox";
    private static final String KEY = "messages";
    private static final int MAX_PENDING = 500;
    private static final Object LOCK = new Object();

    private PendingInboxStore() {}

    static boolean isDefaultSmsApp(Context context) {
        try {
            String defaultPackage = Telephony.Sms.getDefaultSmsPackage(context);
            return context.getPackageName().equals(defaultPackage);
        } catch (Exception e) {
            return false;
        }
    }

    static void append(Context context, JSONArray items) {
        if (items == null || items.length() == 0) return;
        synchronized (LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray current;
            try {
                current = new JSONArray(prefs.getString(KEY, "[]"));
            } catch (Exception e) {
                current = new JSONArray();
            }
            for (int i = 0; i < items.length(); i++) {
                Object item = items.opt(i);
                if (item != null) current.put(item);
            }
            JSONArray trimmed = new JSONArray();
            int start = Math.max(0, current.length() - MAX_PENDING);
            for (int i = start; i < current.length(); i++) {
                trimmed.put(current.opt(i));
            }
            prefs.edit().putString(KEY, trimmed.toString()).commit();
        }
    }

    static JSONArray drain(Context context) {
        synchronized (LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray rows;
            try {
                rows = new JSONArray(prefs.getString(KEY, "[]"));
            } catch (Exception e) {
                rows = new JSONArray();
            }
            prefs.edit().remove(KEY).commit();
            return rows;
        }
    }
}
