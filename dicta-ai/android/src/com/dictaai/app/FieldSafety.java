package com.dictaai.app;

import android.text.InputType;
import android.view.inputmethod.EditorInfo;

/**
 * Regras de privacidade do teclado para o campo de texto em foco.
 * Funções puras sobre os números do EditorInfo, para poderem ser testadas sem Android.
 */
final class FieldSafety {
    private FieldSafety() {}

    /** Campo de senha: o teclado não dita nem lê o texto dele. */
    static boolean isPassword(int inputType) {
        int cls = inputType & InputType.TYPE_MASK_CLASS;
        int variation = inputType & InputType.TYPE_MASK_VARIATION;
        if (cls == InputType.TYPE_CLASS_TEXT) {
            return variation == InputType.TYPE_TEXT_VARIATION_PASSWORD
                    || variation == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
                    || variation == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD;
        }
        return cls == InputType.TYPE_CLASS_NUMBER && variation == InputType.TYPE_NUMBER_VARIATION_PASSWORD;
    }

    /**
     * O app pediu modo anônimo (ex.: aba anônima do navegador): o ditado funciona, mas o
     * texto que já está no campo não é enviado à IA como contexto.
     */
    @android.annotation.SuppressLint("InlinedApi") // constante copiada na compilação; no Android 7 ela só nunca vem marcada
    static boolean isIncognito(int imeOptions) {
        return (imeOptions & EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING) != 0;
    }

    /** Identifica o campo em foco (app + campo + sessão), para não inserir texto no lugar errado. */
    static String fieldKey(String packageName, int fieldId, int session) {
        return packageName + "#" + fieldId + "#" + session;
    }
}
