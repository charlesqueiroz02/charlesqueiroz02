package com.dictaai.app;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Configuração da IA compartilhada com o app web: dicta-ai/shared/ai-config.json,
 * empacotado no APK como asset (build.gradle.kts). Instruções, guia de cada estilo,
 * lista de modelos e regras de modelo aposentado/indisponível vêm todos de lá.
 */
final class AiConfig {
    static final String ASSET = "ai-config.json";
    private static AiConfig instance;

    final String systemPrompt;
    final List<String> autoModels;
    final Pattern retiredModel;
    final Pattern unavailableError;
    private final JSONObject tone, length, styles;
    private final String dictionaryLine;

    private AiConfig(JSONObject json) throws Exception {
        systemPrompt = json.getString("systemPrompt");
        JSONArray models = json.getJSONArray("autoModels");
        List<String> list = new ArrayList<String>();
        for (int i = 0; i < models.length(); i++) list.add(models.getString(i));
        autoModels = Collections.unmodifiableList(list);
        retiredModel = Pattern.compile(json.getString("retiredModelPattern"));
        unavailableError = Pattern.compile(json.getString("unavailableErrorPattern"), Pattern.CASE_INSENSITIVE);
        tone = json.getJSONObject("tone");
        length = json.getJSONObject("length");
        styles = json.getJSONObject("styles");
        dictionaryLine = json.getString("dictionaryLine");
    }

    /** Lido uma vez do APK; um arquivo ausente ou inválido é erro de build, não de uso */
    static synchronized AiConfig get(Context ctx) {
        if (instance == null) {
            try {
                instance = new AiConfig(new JSONObject(readAsset(ctx, ASSET)));
            } catch (Exception e) {
                throw new IllegalStateException("ai-config.json ausente ou inválido no APK", e);
            }
        }
        return instance;
    }

    /** Guia do estilo com tom e tamanho preenchidos (formality/brevity de 1 a 5) */
    String styleGuideline(String mode, int formality, int brevity) {
        String template = styles.optString(mode, styles.optString("default", ""));
        return fill(template, tone.optString(levelKey(formality)), length.optString(levelKey(brevity)));
    }

    String dictionaryLine(String terms) {
        return dictionaryLine.replace("{terms}", terms);
    }

    // ---------- Funções puras (testadas na JVM) ----------

    static String fill(String template, String toneText, String lengthText) {
        return template.replace("{tone}", toneText).replace("{length}", lengthText);
    }

    /** 1–2 baixo, 3 médio, 4–5 alto — igual ao app web (levelText em config.ts) */
    static String levelKey(int value) {
        return value <= 2 ? "low" : value >= 4 ? "high" : "mid";
    }

    /** Modelo que o Google não libera mais para chaves novas */
    static boolean isRetired(String id, Pattern retired) {
        return id == null || retired.matcher(id).find();
    }

    /** Resposta da API dizendo que o modelo não existe / não está liberado para a chave */
    static boolean isModelUnavailable(int code, String msg, Pattern unavailable) {
        if (code == 404) return true;
        if (code != 400 && code != 403) return false;
        String m = msg == null ? "" : msg.toLowerCase(Locale.ROOT);
        if (m.contains("api key") && !m.contains("model")) return false;
        return unavailable.matcher(m).find();
    }

    private static String readAsset(Context ctx, String name) throws Exception {
        InputStream in = ctx.getAssets().open(name);
        try {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            return bo.toString("UTF-8");
        } finally {
            in.close();
        }
    }
}
