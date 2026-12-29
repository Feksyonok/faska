function createIosAdapter() {
    const roots = '.learn-test-form, .learning-test-form, form:has(input[name="ANSWER"]), form:has([name="ANSWER[]"]), form:has(textarea[name="ANSWER"])';
    const blocks = 'fieldset, .learn-question, .learning-question, [data-question-id], .learn-test-form, .learning-test-form, form';
    const prompts = 'legend, .learn-question-name, .learn-question-text, .learning-question-title, .question-text, [data-question-text]';
    const controls = 'input[type=radio], input[type=checkbox], textarea, input:not([type]), input[type=text], input[type=number], select';
    return createFormQuestionAdapter({roots, blocks, prompts, controls});
}
