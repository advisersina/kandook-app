package ir.kandook.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Receives WAP_PUSH_DELIVER while Yarmak is the default SMS app. */
public class MmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        // Placeholder required for the default SMS app role.
    }
}
