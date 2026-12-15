package ir.kandook.app;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.database.Cursor;
import android.os.Build;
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
import com.getcapacitor.annotation.PermissionCallback;

import android.Manifest;

import java.util.ArrayList;
import java.util.List;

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

    private final BroadcastReceiver sentReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            int result = getResultCode();
            String phone = intent.getStringExtra("phoneNumber");
            int subId = intent.getIntExtra("subscriptionId", -1);
            JSObject data = new JSObject();
            data.put("phoneNumber", phone);
            data.put("subscriptionId", subId);
            if (result == android.app.Activity.RESULT_OK) {
                notifyListeners("smsSent", data);
            } else {
                data.put("error", "result code " + result);
                notifyListeners("smsFailed", data);
            }
        }
    };

    private final BroadcastReceiver deliveredReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            int result = getResultCode();
            String phone = intent.getStringExtra("phoneNumber");
            int subId = intent.getIntExtra("subscriptionId", -1);
            JSObject data = new JSObject();
            data.put("phoneNumber", phone);
            data.put("subscriptionId", subId);
            if (result == android.app.Activity.RESULT_OK) {
                notifyListeners("smsDelivered", data);
            } else {
                data.put("error", "delivery failed " + result);
                notifyListeners("smsFailed", data);
            }
        }
    };

    @Override
    public void load() {
        super.load();
        Context ctx = getContext();
        IntentFilter sentFilter = new IntentFilter(ACTION_SMS_SENT);
        IntentFilter deliveredFilter = new IntentFilter(ACTION_SMS_DELIVERED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ctx.registerReceiver(sentReceiver, sentFilter, Context.RECEIVER_NOT_EXPORTED);
            ctx.registerReceiver(deliveredReceiver, deliveredFilter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            ctx.registerReceiver(sentReceiver, sentFilter);
            ctx.registerReceiver(deliveredReceiver, deliveredFilter);
        }
    }

    @PluginMethod
    public void getSimCards(PluginCall call) {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) {
            call.reject("permission_denied_phone_state");
            return;
        }
        JSArray arr = new JSArray();
        try {
            SubscriptionManager sm = (SubscriptionManager) getContext().getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE);
            List<SubscriptionInfo> subs = sm != null ? sm.getActiveSubscriptionInfoList() : null;
            if (subs != null) {
                for (SubscriptionInfo info : subs) {
                    JSObject o = new JSObject();
                    o.put("slotIndex", info.getSimSlotIndex());
                    CharSequence carrier = info.getCarrierName();
                    o.put("carrierName", carrier != null ? carrier.toString() : "");
                    CharSequence display = info.getDisplayName();
                    o.put("displayName", display != null ? display.toString() : "");
                    o.put("subscriptionId", info.getSubscriptionId());
                    o.put("number", info.getNumber() != null ? info.getNumber() : "");
                    arr.put(o);
                }
            }
        } catch (Exception e) {
            call.reject("read_sims_failed: " + e.getMessage());
            return;
        }
        JSObject ret = new JSObject();
        ret.put("sims", arr);
        call.resolve(ret);
    }

    @PluginMethod
    public void listInbox(PluginCall call) {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) {
            call.reject("permission_denied_read_sms");
            return;
        }
        int limit = call.getInt("limit", 100);
        JSArray arr = new JSArray();
        Cursor cursor = null;
        try {
            cursor = getContext().getContentResolver().query(
                Uri.parse("content://sms/inbox"),
                new String[]{"address", "body", "date"},
                null, null, "date DESC");
            while (cursor != null && cursor.moveToNext() && arr.length() < limit) {
                JSObject o = new JSObject();
                o.put("phoneNumber", cursor.getString(0) != null ? cursor.getString(0) : "");
                o.put("body", cursor.getString(1) != null ? cursor.getString(1) : "");
                o.put("date", cursor.getLong(2));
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
    public void sendSms(PluginCall call) {
        String phoneNumber = call.getString("phoneNumber");
        String message = call.getString("message");
        Integer subscriptionId = call.getInt("subscriptionId");
        if (phoneNumber == null || message == null || subscriptionId == null) {
            call.reject("missing_params");
            return;
        }
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) {
            call.reject("permission_denied_sms");
            return;
        }
        try {
            SmsManager smsManager = SmsManager.getSmsManagerForSubscriptionId(subscriptionId);
            ArrayList<String> parts = smsManager.divideMessage(message);

            int requestCode = (int) (System.currentTimeMillis() & 0xfffffff);
            Intent sentIntent = new Intent(ACTION_SMS_SENT);
            sentIntent.putExtra("phoneNumber", phoneNumber);
            sentIntent.putExtra("subscriptionId", subscriptionId);
            PendingIntent sentPI = PendingIntent.getBroadcast(
                getContext(), requestCode, sentIntent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

            Intent deliveredIntent = new Intent(ACTION_SMS_DELIVERED);
            deliveredIntent.putExtra("phoneNumber", phoneNumber);
            deliveredIntent.putExtra("subscriptionId", subscriptionId);
            PendingIntent deliveredPI = PendingIntent.getBroadcast(
                getContext(), requestCode + 1, deliveredIntent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

            if (parts.size() > 1) {
                ArrayList<PendingIntent> sentIntents = new ArrayList<>();
                ArrayList<PendingIntent> deliveredIntents = new ArrayList<>();
                for (int i = 0; i < parts.size(); i++) {
                    sentIntents.add(sentPI);
                    deliveredIntents.add(deliveredPI);
                }
                smsManager.sendMultipartTextMessage(phoneNumber, null, parts, sentIntents, deliveredIntents);
            } else {
                smsManager.sendTextMessage(phoneNumber, null, message, sentPI, deliveredPI);
            }
            JSObject ret = new JSObject();
            ret.put("submitted", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("send_failed: " + e.getMessage());
        }
    }

    @PermissionCallback
    public void onPermissionResult(PluginCall call) {
        // default resolution handled by base; just resolve
        call.resolve();
    }
}