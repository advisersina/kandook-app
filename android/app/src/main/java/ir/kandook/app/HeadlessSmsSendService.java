package ir.kandook.app;

import android.app.Service;
import android.content.Intent;
import android.os.IBinder;

/** Required service for RESPOND_VIA_MESSAGE in the default SMS app role. */
public class HeadlessSmsSendService extends Service {
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
