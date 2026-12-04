package com.dictaai.app;

import android.content.Context;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Vibrator;

import org.json.JSONObject;

/** Bipes e vibração do teclado, respeitando as preferências sincronizadas pelo app */
final class ImeFeedback {
    private final Context ctx;
    private ToneGenerator tone;
    private JSONObject cfg = new JSONObject();

    ImeFeedback(Context ctx) {
        this.ctx = ctx;
        try { tone = new ToneGenerator(AudioManager.STREAM_NOTIFICATION, 35); } catch (Exception ignored) {}
    }

    void setConfig(JSONObject cfg) {
        this.cfg = cfg;
    }

    private boolean soundsOn() {
        return cfg.optBoolean("sounds", true);
    }

    /** Versões antigas só tinham "sounds" (som + vibração juntos): usa como padrão */
    private boolean hapticsOn() {
        return cfg.optBoolean("haptics", soundsOn());
    }

    void beep(boolean start) {
        if (tone == null || !soundsOn()) return;
        try { tone.startTone(start ? ToneGenerator.TONE_PROP_BEEP : ToneGenerator.TONE_PROP_ACK, 90); } catch (Exception ignored) {}
    }

    void haptic(int ms) {
        if (!hapticsOn()) return;
        try {
            Vibrator v = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null) v.vibrate(ms);
        } catch (Exception ignored) {}
    }

    void release() {
        if (tone != null) tone.release();
    }
}
