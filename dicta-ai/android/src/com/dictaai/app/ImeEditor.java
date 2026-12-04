package com.dictaai.app;

import android.inputmethodservice.InputMethodService;
import android.view.KeyEvent;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;

/**
 * Edição do texto no campo do app em foco: digitar, inserir o texto da IA (com espaço
 * automático), desfazer essa inserção, apagar e Enter.
 */
final class ImeEditor {
    private final InputMethodService ims;
    /** Último texto inserido pela IA, para o "Desfazer"; null quando não há o que desfazer */
    private String lastInserted = null;

    ImeEditor(InputMethodService ims) {
        this.ims = ims;
    }

    boolean canUndo() {
        return lastInserted != null;
    }

    void forgetUndo() {
        lastInserted = null;
    }

    String textBefore(int n) {
        InputConnection ic = ims.getCurrentInputConnection();
        if (ic == null) return "";
        CharSequence cs = ic.getTextBeforeCursor(n, 0);
        return cs == null ? "" : cs.toString();
    }

    /** Digita um caractere ou espaço (tecla comum) */
    void type(String text) {
        InputConnection ic = ims.getCurrentInputConnection();
        if (ic == null) return;
        ic.commitText(text, 1);
        lastInserted = null;
    }

    /** Insere o texto da IA, com espaço antes se necessário, e guarda para o "Desfazer" */
    void insertDictation(String text) {
        InputConnection ic = ims.getCurrentInputConnection();
        if (ic == null) return;
        String out = text;
        String b = textBefore(1);
        if (b.length() > 0 && !Character.isWhitespace(b.charAt(0))) out = " " + out;
        lastInserted = out;
        ic.commitText(out, 1);
    }

    /** Desfaz a última inserção da IA; devolve true se o texto ainda estava lá e foi apagado */
    boolean undo() {
        if (lastInserted == null) return false;
        InputConnection ic = ims.getCurrentInputConnection();
        if (ic == null) return false;
        boolean undone = false;
        String b = textBefore(lastInserted.length());
        if (b.equals(lastInserted)) {
            ic.deleteSurroundingText(lastInserted.length(), 0);
            undone = true;
        }
        lastInserted = null;
        return undone;
    }

    void deleteOne() {
        InputConnection ic = ims.getCurrentInputConnection();
        if (ic == null) return;
        CharSequence sel = ic.getSelectedText(0);
        if (sel != null && sel.length() > 0) ic.commitText("", 1);
        else {
            ic.sendKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DEL));
            ic.sendKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_DEL));
        }
        lastInserted = null;
    }

    /** Enter: executa a ação do campo (Enviar, Buscar…) ou quebra a linha */
    void enter() {
        InputConnection ic = ims.getCurrentInputConnection();
        if (ic == null) return;
        EditorInfo ei = ims.getCurrentInputEditorInfo();
        int action = ei != null ? (ei.imeOptions & EditorInfo.IME_MASK_ACTION) : EditorInfo.IME_ACTION_NONE;
        boolean noEnterAction = ei != null && (ei.imeOptions & EditorInfo.IME_FLAG_NO_ENTER_ACTION) != 0;
        boolean multiLine = ei != null && (ei.inputType & EditorInfo.TYPE_TEXT_FLAG_MULTI_LINE) != 0;
        if (!noEnterAction && !multiLine && action != EditorInfo.IME_ACTION_NONE && action != EditorInfo.IME_ACTION_UNSPECIFIED) {
            ic.performEditorAction(action);
        } else {
            ic.sendKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ENTER));
            ic.sendKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ENTER));
        }
        lastInserted = null;
    }
}
