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

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        stopSelf(startId);
        return START_NOT_STICKY;
    }
}
