package com.dictaai.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Regras do teclado lidas do mesmo ai-config.json que o app web usa */
public class AiConfigTest {

    private static String config() throws Exception {
        return new String(Files.readAllBytes(Paths.get("../shared/ai-config.json")), StandardCharsets.UTF_8);
    }

    /** Lê um campo de texto simples do JSON (org.json não roda na JVM dos testes) */
    private static String field(String json, String name) {
        Matcher m = Pattern.compile("\"" + name + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"").matcher(json);
        assertTrue("campo " + name, m.find());
        return m.group(1).replace("\\\\", "\\");
    }

    @Test
    public void temGuiaParaTodosOsEstilosDoTeclado() throws Exception {
        String json = config();
        for (String mode : new String[]{"casual", "email", "bullet", "meeting", "verbatim", "social", "summary", "default"}) {
            assertTrue("estilo " + mode, json.contains("\"" + mode + "\":"));
        }
        assertTrue("ata com responsáveis e prazos", field(json, "meeting").contains("responsáveis e prazos"));
    }

    @Test
    public void modelosAposentados() throws Exception {
        Pattern retired = Pattern.compile(field(config(), "retiredModelPattern"));
        assertTrue(AiConfig.isRetired("gemini-2.5-flash", retired));
        assertTrue(AiConfig.isRetired(null, retired));
        assertFalse(AiConfig.isRetired("gemini-3.5-flash-lite", retired));
        assertFalse(AiConfig.isRetired("gemini-flash-latest", retired));
    }

    @Test
    public void modeloIndisponivelVersusChaveInvalida() throws Exception {
        Pattern unavailable = Pattern.compile(field(config(), "unavailableErrorPattern"), Pattern.CASE_INSENSITIVE);
        String gone = "This model models/gemini-2.5-flash is no longer available to new users.";
        assertTrue(AiConfig.isModelUnavailable(400, gone, unavailable));
        assertTrue(AiConfig.isModelUnavailable(403, gone, unavailable));
        assertTrue(AiConfig.isModelUnavailable(404, "x", unavailable));
        assertFalse(AiConfig.isModelUnavailable(400, "API key not valid. Please pass a valid API key.", unavailable));
        assertFalse(AiConfig.isModelUnavailable(429, gone, unavailable));
    }

    @Test
    public void tomETamanhoIguaisAoApp() {
        assertEquals("low", AiConfig.levelKey(1));
        assertEquals("low", AiConfig.levelKey(2));
        assertEquals("mid", AiConfig.levelKey(3));
        assertEquals("high", AiConfig.levelKey(4));
        assertEquals("Tom: formal. Tamanho: curto.", AiConfig.fill("Tom: {tone}. Tamanho: {length}.", "formal", "curto"));
    }
}
