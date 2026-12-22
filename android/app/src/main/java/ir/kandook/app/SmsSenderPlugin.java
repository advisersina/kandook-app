package ir.kandook.app;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.provider.Telephony;
import android.telephony.SmsManager;
import android.telephony.SubscriptionInfo;
import android.telephony.SubscriptionManager;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

@CapacitorPlugin(
    name = "SmsSender",
    permissions = {
        @Permission(strings = {Manifest.permission.SEND_SMS, Manifest.permission.READ_SMS}, alias = "sms"),
        @Permission(strings = {Manifest.permission.READ_PHONE_STATE}, alias = "phone")
    }
)
public class SmsSenderPlugin extends Plugin {
    private static final String ACTION_SMS_SENT = "ir.kandook.app.SMS_SENT";
    private static final String ACTION_SMS_DELIVERED = "ir.kandook.app.SMS_DELIVERED";
    private final AtomicInteger requestCounter = new AtomicInteger(1000);

    private static JSObject eventData(Intent intent) {
        JSObject data = new JSObject();
        String phone = intent.getStringExtra("phoneNumber");
        data.put("phoneNumber", phone != null ? phone : "");
        data.put("subscriptionId", intent.getIntExtra("subscriptionId", -1));
        data.put("attemptId", intent.getStringExtra("attemptId"));
        data.put("messageId", intent.getStringExtra("messageId"));
        data.put("recipientId", intent.getStringExtra("recipientId"));
        data.put("campaignId", intent.getStringExtra("campaignId"));
        data.put("partIndex", intent.getIntExtra("partIndex", 0));
        data.put("totalParts", intent.getIntExtra("totalParts", 1));
        return data;
    }

    private static String resultName(int resultCode) {
        switch (resultCode) {
            case SmsManager.RESULT_ERROR_GENERIC_FAILURE:
                return "RESULT_ERROR_GENERIC_FAILURE";
            case SmsManager.RESULT_ERROR_NO_SERVICE:
                return "RESULT_ERROR_NO_SERVICE";
            case SmsManager.RESULT_ERROR_NULL_PDU:
                return "RESULT_ERROR_NULL_PDU";
            case SmsManager.RESULT_ERROR_RADIO_OFF:
                return "RESULT_ERROR_RADIO_OFF";
            default:
                return "RESULT_CODE_" + resultCode;
        }
    }

    private boolean hasActiveReceiver = false;

    private final BroadcastReceiver incomingSmsReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            JSObject data = new JSObject();
            data.put("received", true);
            notifyListeners("smsReceived", data);
        }
    };

    private final BroadcastReceiver sentReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            int result = getResultCode();
            JSObject data = eventData(intent);
            data.put("resultCode", result);
            boolean ok = result == Activity.RESULT_OK;
            if (!ok) data.put("error", resultName(result) + ": " + result);

            // Every multipart segment reports independently.
            notifyListeners("smsPartSent", data);

            // Summary events are emitted for personal sends (messageId) and old sends without an id.
            String attemptId = intent.getStringExtra("attemptId");
            String messageId = intent.getStringExtra("messageId");
            boolean emitSummary = attemptId == null || attemptId.isEmpty() || (messageId != null && !messageId.isEmpty());
            if (emitSummary) {
                if (ok) {
                    notifyListeners("smsSent", data);
                } else {
                    notifyListeners("smsFailed", data);
                }
            }
        }
    };

    private final BroadcastReceiver deliveredReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            int result = getResultCode();
            JSObject data = eventData(intent);
            data.put("resultCode", result);
            boolean ok = result == Activity.RESULT_OK;
            if (!ok) data.put("error", "delivery failed " + resultName(result) + ": " + result);

            notifyListeners("smsPartDelivered", data);

            String attemptId = intent.getStringExtra("attemptId");
            String messageId = intent.getStringExtra("messageId");
            boolean emitSummary = attemptId == null || attemptId.isEmpty() || (messageId != null && !messageId.isEmpty());
            if (emitSummary) {
                if (ok) {
                    notifyListeners("smsDelivered", data);
                } else {
                    notifyListeners("smsFailed", data);
                }
            }
        }
    };

    @Override
    public void load() {
        super.load();
        if (hasActiveReceiver) return;
        Context ctx = getContext();
        IntentFilter sentFilter = new IntentFilter(ACTION_SMS_SENT);
        IntentFilter deliveredFilter = new IntentFilter(ACTION_SMS_DELIVERED);
        IntentFilter incomingFilter = new IntentFilter(PendingInboxStore.ACTION_SMS_RECEIVED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ctx.registerReceiver(sentReceiver, sentFilter, Context.RECEIVER_NOT_EXPORTED);
            ctx.registerReceiver(deliveredReceiver, deliveredFilter, Context.RECEIVER_NOT_EXPORTED);
            ctx.registerReceiver(incomingSmsReceiver, incomingFilter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            ctx.registerReceiver(sentReceiver, sentFilter);
            ctx.registerReceiver(deliveredReceiver, deliveredFilter);
            ctx.registerReceiver(incomingSmsReceiver, incomingFilter);
        }
        hasActiveReceiver = true;
    }

    @PluginMethod
    public void getSimCards(PluginCall call) {
        JSArray arr = new JSArray();
        boolean fallbackDefault = false;
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) {
            // No permission: the web layer shows only the «پیشفرض» option and no error.
            fallbackDefault = true;
        } else {
            try {
                SubscriptionManager sm = (SubscriptionManager) getContext().getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE);
                List<SubscriptionInfo> subs = sm != null ? sm.getActiveSubscriptionInfoList() : null;
                if (subs != null) {
                    for (SubscriptionInfo info : subs) {
                        JSObject o = new JSObject();
                        int subId = info.getSubscriptionId();
                        o.put("id", "sim_" + subId);
                        o.put("slotIndex", info.getSimSlotIndex());
                        CharSequence carrier = info.getCarrierName();
                        String carrierName = carrier != null ? carrier.toString() : "";
                        o.put("carrierName", carrierName);
                        CharSequence display = info.getDisplayName();
                        String displayName = display != null ? display.toString() : "";
                        o.put("displayName", displayName);
                        String label = !displayName.isEmpty() ? displayName : (!carrierName.isEmpty() ? carrierName : "سیم " + (info.getSimSlotIndex() + 1));
                        o.put("label", label);
                        o.put("subscriptionId", subId);
                        String number = "";
                        try {
                            number = info.getNumber() != null ? info.getNumber() : "";
                        } catch (SecurityException ignored) {
                            // READ_PHONE_NUMBERS may be denied; the slot still works as a sending handle.
                        }
                        o.put("number", number);
                        arr.put(o);
                    }
                }
                if (arr.length() == 0) fallbackDefault = true;
            } catch (Exception e) {
                fallbackDefault = true;
                arr = new JSArray();
            }
        }
        JSObject ret = new JSObject();
        ret.put("sims", arr);
        ret.put("fallbackDefault", fallbackDefault);
        call.resolve(ret);
    }

    private static boolean containsSubscription(List<SubscriptionInfo> subs, int subId) {
        if (subs == null) return false;
        for (SubscriptionInfo info : subs) {
            if (info.getSubscriptionId() == subId) return true;
        }
        return false;
    }

    /** Returns the requested active subscription ID, or the default SMS subscription, or INVALID (-1). */
    private int resolveSubscriptionId(Integer requested) {
        SubscriptionManager sm = (SubscriptionManager) getContext().getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE);
        List<SubscriptionInfo> subs = null;
        if (sm != null) {
            try {
                subs = sm.getActiveSubscriptionInfoList();
            } catch (SecurityException ignored) {
                // Without READ_PHONE_STATE the active list is unavailable; trust a non-negative handle.
            }
        }
        if (requested != null && requested >= 0) {
            if (subs == null || containsSubscription(subs, requested)) return requested;
        }
        int defaultId = SubscriptionManager.getDefaultSmsSubscriptionId();
        if (defaultId >= 0 && (subs == null || containsSubscription(subs, defaultId))) return defaultId;
        return SubscriptionManager.INVALID_SUBSCRIPTION_ID;
    }

    private SmsManager smsManagerFor(int subscriptionId) {
        if (subscriptionId < 0) return SmsManager.getDefault();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            SmsManager base = getContext().getSystemService(SmsManager.class);
            if (base != null) {
                try {
                    return base.createForSubscriptionId(subscriptionId);
                } catch (Exception ignored) {
                    // Fall through to the default manager.
                }
            }
            return SmsManager.getDefault();
        }
        // Android 8 to 11 (API 26-30): the static per-subscription factory works since API 22.
        @SuppressWarnings("deprecation")
        SmsManager manager = SmsManager.getSmsManagerForSubscriptionId(subscriptionId);
        return manager != null ? manager : SmsManager.getDefault();
    }

    private PendingIntent makePendingIntent(String action, PluginCall call, int subscriptionId, int requestCode, int partIndex, int totalParts) {
        Intent intent = new Intent(action);
        intent.setPackage(getContext().getPackageName());
        intent.putExtra("phoneNumber", call.getString("phoneNumber"));
        intent.putExtra("subscriptionId", subscriptionId);
        intent.putExtra("attemptId", call.getString("attemptId"));
        intent.putExtra("messageId", call.getString("messageId"));
        intent.putExtra("recipientId", call.getString("recipientId"));
        intent.putExtra("campaignId", call.getString("campaignId"));
        intent.putExtra("partIndex", partIndex);
        intent.putExtra("totalParts", totalParts);
        return PendingIntent.getBroadcast(
            getContext(),
            requestCode,
            intent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
    }

    private boolean isDefaultSmsAppInternal() {
        try {
            String defaultPackage = Telephony.Sms.getDefaultSmsPackage(getContext());
            return getContext().getPackageName().equals(defaultPackage);
        } catch (Exception e) {
            return false;
        }
    }

    @PluginMethod
    public void isDefaultSmsApp(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("isDefault", isDefaultSmsAppInternal());
        ret.put("packageName", getContext().getPackageName());
        call.resolve(ret);
    }

    @PluginMethod
    public void openDefaultSmsSettings(PluginCall call) {
        Intent intent = new Intent(Telephony.Sms.Intents.ACTION_CHANGE_DEFAULT);
        intent.putExtra(Telephony.Sms.Intents.EXTRA_PACKAGE_NAME, getContext().getPackageName());
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (Exception firstError) {
            try {
                Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                fallback.setData(Uri.parse("package:" + getContext().getPackageName()));
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
            } catch (Exception secondError) {
                call.reject("open_default_sms_settings_failed: " + secondError.getMessage());
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void listInbox(PluginCall call) {
        if (!isDefaultSmsAppInternal()) {
            call.reject("not_default_sms_app");
            return;
        }
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) {
            call.reject("permission_denied_read_sms");
            return;
        }
        int requested = call.getInt("limit", 200);
        int limit = Math.max(1, Math.min(requested, 500));
        JSArray arr = new JSArray();
        Cursor cursor = null;
        try {
            cursor = getContext().getContentResolver().query(
                Uri.parse("content://sms/inbox"),
                new String[]{"_id", "address", "body", "date"},
                null, null, "date DESC");
            while (cursor != null && cursor.moveToNext() && arr.length() < limit) {
                JSObject o = new JSObject();
                o.put("deviceId", cursor.getString(0) != null ? cursor.getString(0) : "");
                o.put("phoneNumber", cursor.getString(1) != null ? cursor.getString(1) : "");
                o.put("body", cursor.getString(2) != null ? cursor.getString(2) : "");
                o.put("date", cursor.getLong(3));
                arr.put(o);
            }
        } catch (Exception e) {
            call.reject("read_inbox_failed: " + e.getMessage());
            return;
        } finally {
            if (cursor != null) cursor.close();
        }
        JSObject ret = new JSObject();
        ret.put("messages", arr);
        call.resolve(ret);
    }

    @PluginMethod
    public void drainPendingInbox(PluginCall call) {
        JSONArray rows = PendingInboxStore.drain(getContext());
        JSArray arr = new JSArray();
        for (int i = 0; i < rows.length(); i++) {
            JSONObject item = rows.optJSONObject(i);
            if (item == null) continue;
            JSObject o = new JSObject();
            o.put("phoneNumber", item.optString("phoneNumber", ""));
            o.put("body", item.optString("body", ""));
            o.put("date", item.optLong("date", 0L));
            arr.put(o);
        }
        JSObject ret = new JSObject();
        ret.put("messages", arr);
        call.resolve(ret);
    }

    @PluginMethod
    public void sendSms(PluginCall call) {
        String phoneNumber = call.getString("phoneNumber");
        String message = call.getString("message");
        Integer requestedSubscriptionId = call.getInt("subscriptionId");
        if (phoneNumber == null || phoneNumber.trim().isEmpty() || message == null || message.isEmpty()) {
            call.reject("missing_params");
            return;
        }
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) {
            call.reject("permission_denied_sms");
            return;
        }
        try {
            // Missing or invalid subscription ID falls back to the default SMS SIM.
            int subscriptionId = resolveSubscriptionId(requestedSubscriptionId);
            SmsManager smsManager = smsManagerFor(subscriptionId);
            if (smsManager == null) {
                call.reject("sms_manager_unavailable");
                return;
            }

            ArrayList<String> parts = smsManager.divideMessage(message);
            if (parts == null || parts.isEmpty()) {
                call.reject("empty_message_parts");
                return;
            }

            ArrayList<PendingIntent> sentIntents = new ArrayList<>();
            ArrayList<PendingIntent> deliveredIntents = new ArrayList<>();
            for (int i = 0; i < parts.size(); i++) {
                // Unique codes for every part and every send prevent overlapping sends from reusing a PendingIntent.
                int sentCode = requestCounter.incrementAndGet() & 0x7fffffff;
                int deliveredCode = requestCounter.incrementAndGet() & 0x7fffffff;
                sentIntents.add(makePendingIntent(ACTION_SMS_SENT, call, subscriptionId, sentCode, i, parts.size()));
                deliveredIntents.add(makePendingIntent(ACTION_SMS_DELIVERED, call, subscriptionId, deliveredCode, i, parts.size()));
            }

            if (parts.size() > 1) {
                smsManager.sendMultipartTextMessage(phoneNumber, null, parts, sentIntents, deliveredIntents);
            } else {
                smsManager.sendTextMessage(phoneNumber, null, message, sentIntents.get(0), deliveredIntents.get(0));
            }
            JSObject ret = new JSObject();
            ret.put("submitted", true);
            ret.put("partCount", parts.size());
            call.resolve(ret);
        } catch (SecurityException e) {
            call.reject("permission_denied_sms: " + e.getMessage());
        } catch (Exception e) {
            call.reject("send_failed: " + e.getMessage());
        }
    }
}
