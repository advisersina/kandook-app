package ir.kandook.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Receives SMS_DELIVER while Yarmak is the default SMS app.
 * Live message handling and storage will be added in the next step.
 */
public class SmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        // Placeholder required for the default SMS app role.
    }
}
