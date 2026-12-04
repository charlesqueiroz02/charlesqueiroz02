package com.dictaai.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import android.text.InputType;
import android.view.inputmethod.EditorInfo;

import org.junit.Test;

public class FieldSafetyTest {

    @Test
    public void detectaTodosOsTiposDeCampoDeSenha() {
        assertTrue(FieldSafety.isPassword(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD));
        assertTrue(FieldSafety.isPassword(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD));
        assertTrue(FieldSafety.isPassword(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD));
        assertTrue(FieldSafety.isPassword(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD));
    }

    @Test
    public void camposComunsNaoSaoSenha() {
        assertFalse(FieldSafety.isPassword(InputType.TYPE_CLASS_TEXT));
        assertFalse(FieldSafety.isPassword(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE));
        assertFalse(FieldSafety.isPassword(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS));
        assertFalse(FieldSafety.isPassword(InputType.TYPE_CLASS_NUMBER));
        // campo de telefone não é senha
        assertFalse(FieldSafety.isPassword(InputType.TYPE_CLASS_PHONE));
    }

    @Test
    public void modoAnonimoDoApp() {
        assertTrue(FieldSafety.isIncognito(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING | EditorInfo.IME_ACTION_SEND));
        assertFalse(FieldSafety.isIncognito(EditorInfo.IME_ACTION_SEND));
    }

    @Test
    public void campoMudaQuandoMudaAppCampoOuSessao() {
        String a = FieldSafety.fieldKey("com.whatsapp", 7, 1);
        assertEquals(a, FieldSafety.fieldKey("com.whatsapp", 7, 1));
        assertNotEquals(a, FieldSafety.fieldKey("com.whatsapp", 7, 2));
        assertNotEquals(a, FieldSafety.fieldKey("com.whatsapp", 8, 1));
        assertNotEquals(a, FieldSafety.fieldKey("com.google.android.gm", 7, 1));
    }
}
