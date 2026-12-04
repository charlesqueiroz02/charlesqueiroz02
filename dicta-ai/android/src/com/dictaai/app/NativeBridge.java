package com.dictaai.app;

import android.Manifest;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Vibrator;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.util.Locale;

/**
 * Ponte JavaScript ↔ Android: o que o app web chama em window.DictaNative
 * (lista dos métodos em app/src/lib/native.ts). Copiar, compartilhar, falar em voz alta,
 * vibrar, configurar o teclado e enviar as preferências para ele.
 */
final class NativeBridge {
    private final MainActivity a;
    private TextToSpeech tts;
    private boolean ttsReady = false;

    NativeBridge(MainActivity activity) {
        this.a = activity;
    }

    /** Libera a leitura em voz alta (chamado no onDestroy da tela) */
    void shutdown() {
        if (tts != null) tts.shutdown();
    }

        @JavascriptInterface
        public void copy(String text) {
            ClipboardManager cm = (ClipboardManager) a.getSystemService(Context.CLIPBOARD_SERVICE);
            cm.setPrimaryClip(ClipData.newPlainText("Dicta", text));
        }

        @JavascriptInterface
        public void share(final String text) {
            a.runOnUiThread(new Runnable() {
                public void run() {
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType("text/plain");
                    i.putExtra(Intent.EXTRA_TEXT, text);
                    a.startActivity(Intent.createChooser(i, "Compartilhar texto"));
                }
            });
        }

        @JavascriptInterface
        public void shareFile(String base64, String filename, final String mime) {
            try {
                String safe = filename.replaceAll("[^A-Za-z0-9._-]", "_");
                File dir = new File(a.getCacheDir(), "share");
                dir.mkdirs();
                File f = new File(dir, safe);
                FileOutputStream fo = new FileOutputStream(f);
                fo.write(Base64.decode(base64, Base64.DEFAULT));
                fo.close();
                // mesmo endereço do ShareProvider no AndroidManifest.xml: "<id do app>.share"
                final Uri uri = Uri.parse("content://" + a.getPackageName() + ".share/" + safe);
                a.runOnUiThread(new Runnable() {
                    public void run() {
                        Intent i = new Intent(Intent.ACTION_SEND);
                        i.setType(mime);
                        i.putExtra(Intent.EXTRA_STREAM, uri);
                        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        Intent ch = Intent.createChooser(i, "Salvar ou enviar arquivo");
                        ch.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        a.startActivity(ch);
                    }
                });
            } catch (Exception e) {
                toast("Falha ao gerar arquivo");
            }
        }

        @JavascriptInterface
        public void setConfig(String json) {
            try {
                new JSONObject(json);
                a.getSharedPreferences("dicta", Context.MODE_PRIVATE).edit().putString("config", json).apply();
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void speak(final String text, final String lang) {
            a.runOnUiThread(new Runnable() {
                public void run() {
                    if (tts == null) {
                        tts = new TextToSpeech(a, new TextToSpeech.OnInitListener() {
                            public void onInit(int status) {
                                ttsReady = status == TextToSpeech.SUCCESS;
                                if (ttsReady) doSpeak(text, lang);
                            }
                        });
                    } else if (ttsReady) {
                        doSpeak(text, lang);
                    }
                }
            });
        }

        @JavascriptInterface
        public void stopSpeaking() {
            if (tts != null) tts.stop();
        }

        @JavascriptInterface
        public void vibrate(int ms) {
            try {
                Vibrator v = (Vibrator) a.getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null) v.vibrate(Math.max(5, Math.min(ms, 200)));
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void openKeyboardSettings() {
            a.runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        a.startActivity(new Intent(Settings.ACTION_INPUT_METHOD_SETTINGS));
                        toast("Ative \"Dicta AI – Teclado de Voz\" e volte ao app");
                    } catch (Exception e) {
                        toast("Abra Configurações › Teclados");
                    }
                }
            });
        }

        @JavascriptInterface
        public void showKeyboardPicker() {
            a.runOnUiThread(new Runnable() {
                public void run() {
                    InputMethodManager imm = (InputMethodManager) a.getSystemService(Context.INPUT_METHOD_SERVICE);
                    imm.showInputMethodPicker();
                }
            });
        }

        @JavascriptInterface
        public String getKeyboardStatus() {
            try {
                return new JSONObject()
                        .put("enabled", imeEnabled(a))
                        .put("selected", imeSelected(a))
                        .put("mic", a.hasMic()).toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void requestMicPermission() {
            a.runOnUiThread(new Runnable() {
                public void run() {
                    if (a.hasMic()) { a.notifyResume(); return; }
                    a.requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MainActivity.REQ_MIC);
                }
            });
        }

        @JavascriptInterface
        public void openUrl(final String url) {
            a.runOnUiThread(new Runnable() { public void run() { a.openExternal(url); } });
        }

        @JavascriptInterface
        public void openAppSettings() {
            a.runOnUiThread(new Runnable() {
                public void run() {
                    Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName()));
                    a.startActivity(i);
                }
            });
        }

        @JavascriptInterface
        public String getVersion() {
            try {
                return a.getPackageManager().getPackageInfo(a.getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "";
            }
        }

    private static boolean imeEnabled(Context c) {
        String list = Settings.Secure.getString(c.getContentResolver(), Settings.Secure.ENABLED_INPUT_METHODS);
        String me = new ComponentName(c, DictaKeyboardService.class).flattenToShortString();
        String meLong = new ComponentName(c, DictaKeyboardService.class).flattenToString();
        return list != null && (list.contains(me) || list.contains(meLong));
    }

    private static boolean imeSelected(Context c) {
        String cur = Settings.Secure.getString(c.getContentResolver(), Settings.Secure.DEFAULT_INPUT_METHOD);
        if (cur == null) return false;
        ComponentName cn = ComponentName.unflattenFromString(cur);
        return cn != null && cn.getPackageName().equals(c.getPackageName());
    }

    private void doSpeak(String text, String lang) {
        try { tts.setLanguage(Locale.forLanguageTag(lang)); } catch (Exception ignored) {}
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "dicta");
    }

    private void toast(final String m) {
        a.runOnUiThread(new Runnable() {
            public void run() { Toast.makeText(a, m, Toast.LENGTH_LONG).show(); }
        });
    }
}
