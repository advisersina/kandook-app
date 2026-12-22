package ir.kandook.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;

/** Receives WAP_PUSH_DELIVER while Yarmak is the default SMS app. MMS processing is not supported. */
public class MmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        if (!Telephony.Sms.Intents.WAP_PUSH_DELIVER_ACTION.equals(intent.getAction())) return;
        if (!PendingInboxStore.isDefaultSmsApp(context)) return;
        // Required for the default SMS app role; MMS content is intentionally ignored.
    }
}
