package com.dictaai.app;

import android.Manifest;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.inputmethodservice.InputMethodService;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.util.Locale;

/**
 * Teclado de sistema Dicta: toque no microfone, fale, e o texto polido pela IA
 * é digitado direto no app aberto (WhatsApp, Gmail, Teams...).
 */
public class DictaKeyboardService extends InputMethodService {

    private static final String[][] MODES = {
            {"auto", "✨ Auto"}, {"casual", "Chat"}, {"email", "E-mail"}, {"bullet", "Tópicos"},
            {"meeting", "Ata"}, {"verbatim", "Literal"}, {"social", "LinkedIn"}, {"summary", "Resumo"}
    };
    private static final int C_BG = 0xFF0E0F16, C_KEY = 0xFF1C1E2B, C_KEY_PRESSED = 0xFF2A2D40,
            C_TEXT = 0xFFE4E4E7, C_MUTED = 0xFF8B8BA0, C_ACCENT = 0xFF8B5CF6, C_REC = 0xFFF43F5E;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private LinearLayout chipRow;
    private TextView status, micBtn, undoBtn;
    private ImeRecorder rec;
    private ImeFeedback feedback;
    private boolean recording = false, processing = false;
    private long recStart;
    private String mode = "auto";
    private ImeEditor editor;
    private String currentPackage = "";
    /** Campo de senha em foco: ditado desativado. Modo anônimo: sem enviar contexto à IA. */
    private boolean passwordField = false, incognitoField = false;
    /** Muda a cada campo novo; o texto da IA só entra no mesmo campo em que o ditado começou. */
    private int inputSession = 0;
    private String activeFieldKey = "";
    private String recordingFieldKey = "";
    /** Configuração sincronizada pelo app; relida ao abrir o teclado (evita parse de JSON a cada toque) */
    private JSONObject cfg = new JSONObject();

    /** Relê as preferências sincronizadas pelo app (chave, estilo, sons, vibração) */
    private void reloadConfig() {
        cfg = Gemini.config(this);
        feedback.setConfig(cfg);
    }

    private int dp(float v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    private GradientDrawable round(int color, float radius) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(radius));
        return g;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        mode = getSharedPreferences("dicta", MODE_PRIVATE).getString("imeMode", "auto");
        rec = new ImeRecorder(this);
        editor = new ImeEditor(this);
        feedback = new ImeFeedback(this);
        reloadConfig();
    }

    @Override
    public View onCreateInputView() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(C_BG);
        root.setPadding(dp(8), dp(6), dp(8), dp(8));

        // Linha 1: estilos
        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        chipRow = new LinearLayout(this);
        chipRow.setOrientation(LinearLayout.HORIZONTAL);
        hs.addView(chipRow);
        root.addView(hs, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(36)));
        buildChips();

        // Linha 2: status
        status = new TextView(this);
        status.setTextColor(C_MUTED);
        status.setTextSize(13);
        status.setGravity(Gravity.CENTER);
        status.setMaxLines(2);
        LinearLayout.LayoutParams stp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(40));
        root.addView(status, stp);

        // Linha 3: [desfazer] [MIC] [apagar]
        LinearLayout mid = new LinearLayout(this);
        mid.setOrientation(LinearLayout.HORIZONTAL);
        mid.setGravity(Gravity.CENTER_VERTICAL);

        undoBtn = key("↶ Desfazer", 13);
        undoBtn.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { undo(); } });
        mid.addView(undoBtn, new LinearLayout.LayoutParams(0, dp(48), 1f));

        FrameLayout micWrap = new FrameLayout(this);
        micBtn = new TextView(this);
        micBtn.setGravity(Gravity.CENTER);
        micBtn.setTextColor(Color.WHITE);
        micBtn.setTextSize(30);
        micBtn.setText("🎙");
        micBtn.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { toggleMic(); } });
        FrameLayout.LayoutParams mp = new FrameLayout.LayoutParams(dp(84), dp(84), Gravity.CENTER);
        micWrap.addView(micBtn, mp);
        mid.addView(micWrap, new LinearLayout.LayoutParams(0, dp(96), 1.2f));

        TextView del = key("⌫", 22);
        setupRepeatDelete(del);
        mid.addView(del, new LinearLayout.LayoutParams(0, dp(48), 1f));
        root.addView(mid);

        // Linha 4: [🌐] [,] [espaço] [.] [↵]
        LinearLayout bottom = new LinearLayout(this);
        bottom.setOrientation(LinearLayout.HORIZONTAL);
        bottom.setPadding(0, dp(6), 0, 0);
        TextView globe = key("🌐", 18);
        globe.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { switchKeyboard(); } });
        globe.setOnLongClickListener(new View.OnLongClickListener() {
            public boolean onLongClick(View v) {
                ((InputMethodManager) getSystemService(INPUT_METHOD_SERVICE)).showInputMethodPicker();
                return true;
            }
        });
        bottom.addView(globe, keyLp(1f));
        bottom.addView(charKey(","), keyLp(0.8f));
        TextView space = key("espaço", 14);
        space.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { editor.type(" "); refreshMic(); } });
        bottom.addView(space, keyLp(3.4f));
        bottom.addView(charKey("."), keyLp(0.8f));
        bottom.addView(charKey("?"), keyLp(0.8f));
        TextView enter = key("↵", 20);
        enter.setBackground(round(C_ACCENT, 12));
        enter.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { editor.enter(); refreshMic(); } });
        bottom.addView(enter, keyLp(1.2f));
        root.addView(bottom);

        refreshMic();
        return root;
    }

    private LinearLayout.LayoutParams keyLp(float w) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(46), w);
        lp.setMargins(dp(3), 0, dp(3), 0);
        return lp;
    }

    private TextView key(String label, int size) {
        final TextView t = new TextView(this);
        t.setText(label);
        t.setTextColor(C_TEXT);
        t.setTextSize(size);
        t.setGravity(Gravity.CENTER);
        t.setBackground(round(C_KEY, 12));
        t.setOnTouchListener(new View.OnTouchListener() {
            public boolean onTouch(View v, MotionEvent e) {
                if (e.getAction() == MotionEvent.ACTION_DOWN) { v.setAlpha(0.6f); feedback.haptic(8); }
                else if (e.getAction() == MotionEvent.ACTION_UP || e.getAction() == MotionEvent.ACTION_CANCEL) v.setAlpha(1f);
                return false;
            }
        });
        return t;
    }

    private TextView charKey(final String ch) {
        TextView t = key(ch, 20);
        t.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { editor.type(ch); refreshMic(); } });
        return t;
    }

    private void buildChips() {
        chipRow.removeAllViews();
        for (final String[] m : MODES) {
            TextView c = new TextView(this);
            c.setText(m[1]);
            c.setTextSize(12.5f);
            c.setTypeface(Typeface.DEFAULT_BOLD);
            c.setGravity(Gravity.CENTER);
            c.setPadding(dp(14), 0, dp(14), 0);
            boolean sel = m[0].equals(mode);
            c.setTextColor(sel ? Color.WHITE : C_MUTED);
            c.setBackground(round(sel ? C_ACCENT : C_KEY, 18));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(32));
            lp.setMargins(0, 0, dp(6), 0);
            c.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    mode = m[0];
                    getSharedPreferences("dicta", MODE_PRIVATE).edit().putString("imeMode", mode).apply();
                    buildChips();
                    setIdleStatus();
                }
            });
            chipRow.addView(c, lp);
        }
    }

    /** Estilo automático conforme o app em uso */
    private String resolveMode() {
        if (!"auto".equals(mode)) return mode;
        String p = currentPackage == null ? "" : currentPackage.toLowerCase(Locale.ROOT);
        if (p.equals("com.google.android.gm") || p.contains("outlook") || p.contains("mail")) return "email";
        if (p.contains("linkedin")) return "social";
        if (p.contains("keep") || p.contains("notes") || p.contains("notion") || p.contains("todo") || p.contains("tasks")) return "bullet";
        if (p.contains("docs") || p.contains("word")) return "verbatim";
        return "casual";
    }

    private String modeLabel(String id) {
        for (String[] m : MODES) if (m[0].equals(id)) return m[1];
        return id;
    }

    @Override
    public void onStartInputView(EditorInfo info, boolean restarting) {
        super.onStartInputView(info, restarting);
        currentPackage = info != null && info.packageName != null ? info.packageName : "";
        passwordField = info != null && FieldSafety.isPassword(info.inputType);
        incognitoField = info != null && FieldSafety.isIncognito(info.imeOptions);
        if (!restarting) inputSession++;
        activeFieldKey = FieldSafety.fieldKey(currentPackage, info != null ? info.fieldId : 0, inputSession);
        reloadConfig();
        if (!restarting) editor.forgetUndo();
        refreshMic();
        if (!recording && !processing) setIdleStatus();
    }

    @Override
    public void onFinishInput() {
        // Campo fechado: um resultado da IA que chegar depois não pode ser inserido em outro lugar
        inputSession++;
        activeFieldKey = "";
        super.onFinishInput();
    }

    @Override
    public void onFinishInputView(boolean finishingInput) {
        if (recording) cancelRecording();
        super.onFinishInputView(finishingInput);
    }

    private void setIdleStatus() {
        if (status == null) return;
        if (passwordField) {
            setStatus("Campo de senha — ditado desativado por segurança", C_MUTED, false);
        } else if (cfg.optString("apiKey", "").length() == 0) {
            setStatus("Toque aqui para abrir o Dicta e configurar a chave da IA", C_REC, true);
        } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            setStatus("Toque aqui para liberar o microfone no app Dicta", C_REC, true);
        } else {
            String m = resolveMode();
            setStatus("Toque no microfone e fale • estilo: " + modeLabel(m).replace("✨ ", ""), C_MUTED, false);
        }
    }

    private void setStatus(String s, int color, boolean opensApp) {
        status.setText(s);
        status.setTextColor(color);
        if (opensApp) {
            status.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { openApp(); } });
        } else {
            status.setOnClickListener(null);
            status.setClickable(false);
        }
    }

    private void openApp() {
        Intent i = new Intent(this, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        i.putExtra("tab", "keyboard");
        startActivity(i);
    }

    private void refreshMic() {
        if (micBtn == null) return;
        int color = recording ? C_REC : processing ? C_KEY_PRESSED : C_ACCENT;
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                recording ? new int[]{0xFFE11D48, 0xFFF59E0B} : processing ? new int[]{color, color} : new int[]{0xFF7C3AED, 0xFF4F46E5});
        g.setShape(GradientDrawable.OVAL);
        if (recording) g.setStroke(dp(5), 0x55F43F5E);
        micBtn.setBackground(g);
        micBtn.setText(recording ? "■" : processing ? "…" : "🎙");
        micBtn.setTextSize(recording ? 26 : 30);
        micBtn.setScaleX(1f);
        micBtn.setScaleY(1f);
        if (undoBtn != null) undoBtn.setAlpha(editor.canUndo() ? 1f : 0.35f);
    }

    // ---------- Gravação ----------
    private void toggleMic() {
        if (processing) return;
        if (recording) { stopAndProcess(); return; }
        if (passwordField) { setIdleStatus(); return; }
        reloadConfig();
        if (cfg.optString("apiKey", "").length() == 0) { openApp(); return; }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { openApp(); return; }
        startRecording();
    }

    private void startRecording() {
        try {
            rec.start();
            recording = true;
            recStart = System.currentTimeMillis();
            recordingFieldKey = activeFieldKey;
            feedback.beep(true);
            feedback.haptic(25);
            refreshMic();
            ui.post(levelLoop);
        } catch (Exception e) {
            setStatus("Microfone ocupado ou indisponível", C_REC, false);
        }
    }

    private final Runnable levelLoop = new Runnable() {
        public void run() {
            if (!recording) return;
            long secs = (System.currentTimeMillis() - recStart) / 1000;
            setStatus(String.format(Locale.ROOT, "Ouvindo… %d:%02d  • toque ■ para finalizar", secs / 60, secs % 60), 0xFFF9A8D4, false);
            float s = 1f + rec.level() * 0.18f;
            micBtn.setScaleX(s);
            micBtn.setScaleY(s);
            if (secs >= 300) { stopAndProcess(); return; }
            ui.postDelayed(this, 90);
        }
    };

    private void cancelRecording() {
        recording = false;
        rec.cancel();
        refreshMic();
    }

    private void copyToClipboard(String text) {
        ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
        if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("Dicta", text));
    }

    private void stopAndProcess() {
        long dur = System.currentTimeMillis() - recStart;
        recording = false;
        boolean enough = rec.stop();
        feedback.beep(false);
        feedback.haptic(20);
        if (dur < 800 || !enough) {
            rec.cancel();
            refreshMic();
            setStatus("Muito curto — segure o assunto por mais tempo", C_REC, false);
            return;
        }
        processing = true;
        refreshMic();
        setStatus("✨ IA refinando seu texto…", 0xFFC4B5FD, false);

        final String m = resolveMode();
        final String fieldAtStart = recordingFieldKey;
        // O texto já escrito só vai para a IA se a pessoa permitiu no app, e nunca em modo anônimo
        boolean contextAllowed = Gemini.config(this).optBoolean("keyboardContext", false);
        final String before = (incognitoField || !contextAllowed) ? "" : editor.textBefore(600);
        new Thread(new Runnable() {
            public void run() {
                try {
                    byte[] data = rec.readAndDelete();
                    final String text = Gemini.transcribe(DictaKeyboardService.this, data, "audio/aac", m, before);
                    ui.post(new Runnable() {
                        public void run() {
                            processing = false;
                            if (text.length() == 0) {
                                setStatus("Não entendi nenhuma fala. Tente de novo.", C_REC, false);
                            } else if (!fieldAtStart.equals(activeFieldKey)) {
                                // O usuário trocou de conversa/app enquanto a IA respondia
                                copyToClipboard(text);
                                setStatus("O campo mudou — texto copiado, toque e segure para colar", C_MUTED, false);
                            } else {
                                editor.insertDictation(text);
                                feedback.haptic(15);
                                setStatus("✓ Inserido • " + modeLabel(m).replace("✨ ", "") + " — ↶ para desfazer", 0xFF6EE7B7, false);
                            }
                            refreshMic();
                        }
                    });
                } catch (final Gemini.GeminiException e) {
                    ui.post(new Runnable() {
                        public void run() {
                            processing = false;
                            setStatus(e.getMessage(), C_REC, e.fatal);
                            refreshMic();
                        }
                    });
                } catch (final Exception e) {
                    ui.post(new Runnable() {
                        public void run() {
                            processing = false;
                            setStatus("Erro inesperado: " + e.getClass().getSimpleName(), C_REC, false);
                            refreshMic();
                        }
                    });
                }
            }
        }).start();
    }

    // ---------- Edição (ImeEditor) ----------
    private void setupRepeatDelete(final TextView del) {
        final Runnable[] repeat = new Runnable[1];
        repeat[0] = new Runnable() {
            public void run() {
                editor.deleteOne();
                ui.postDelayed(repeat[0], 55);
            }
        };
        del.setOnTouchListener(new View.OnTouchListener() {
            public boolean onTouch(View v, MotionEvent e) {
                switch (e.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        v.setAlpha(0.6f);
                        feedback.haptic(8);
                        editor.deleteOne();
                        ui.postDelayed(repeat[0], 420);
                        return true;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        v.setAlpha(1f);
                        ui.removeCallbacks(repeat[0]);
                        refreshMic();
                        return true;
                }
                return false;
            }
        });
    }

    private void undo() {
        if (editor.undo()) setStatus("Texto desfeito", C_MUTED, false);
        refreshMic();
    }

    private void switchKeyboard() {
        boolean ok = false;
        InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        try {
            android.os.IBinder token = getWindow().getWindow().getAttributes().token;
            ok = imm.switchToNextInputMethod(token, false);
        } catch (Exception ignored) {}
        if (!ok) imm.showInputMethodPicker();
    }

    @Override
    public void onDestroy() {
        ui.removeCallbacks(levelLoop);
        recording = false;
        rec.cancel();
        feedback.release();
        super.onDestroy();
    }
}
