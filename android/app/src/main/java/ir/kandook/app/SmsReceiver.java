package ir.kandook.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Receives new SMS while Yarmak is the default SMS app.
 * Messages are saved to shared storage immediately and then announced to the web layer.
 */
public class SmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        if (!Telephony.Sms.Intents.SMS_DELIVER_ACTION.equals(intent.getAction())) return;
        if (!PendingInboxStore.isDefaultSmsApp(context)) return;
        try {
            SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
            if (parts == null || parts.length == 0) return;

            // Multipart SMS parts arrive together; join parts with the same sender.
            Map<String, JSONObject> bySender = new LinkedHashMap<>();
            for (SmsMessage part : parts) {
                if (part == null) continue;
                String address = part.getDisplayOriginatingAddress();
                if (address == null || address.trim().isEmpty()) address = part.getOriginatingAddress();
                if (address == null) address = "";
                address = address.trim();
                String body = part.getMessageBody();
                if (body == null || body.isEmpty()) continue;
                long date = part.getTimestampMillis() > 0 ? part.getTimestampMillis() : System.currentTimeMillis();
                JSONObject existing = bySender.get(address);
                if (existing == null) {
                    JSONObject row = new JSONObject();
                    row.put("phoneNumber", address);
                    row.put("body", body);
                    row.put("date", date);
                    bySender.put(address, row);
                } else {
                    existing.put("body", existing.optString("body", "") + body);
                }
            }
            if (bySender.isEmpty()) return;

            JSONArray rows = new JSONArray();
            for (JSONObject row : bySender.values()) rows.put(row);
            PendingInboxStore.append(context, rows);

            // Tell the web layer that a new message is available; it drains the shared queue.
            Intent notify = new Intent(PendingInboxStore.ACTION_SMS_RECEIVED);
            notify.setPackage(context.getPackageName());
            context.sendBroadcast(notify);
        } catch (Exception ignored) {
            // A malformed system intent must never crash the default SMS app.
        }
    }
}
