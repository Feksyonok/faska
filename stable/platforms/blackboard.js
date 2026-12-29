function createBlackboardAdapter() {
    const blocks = 'li[id^="question"], [id^="question_"], .assessment-question, .test-question, bb-assessment-question, [data-question-id], fieldset';
    const prompts = '.question-text, .questionText, .question-content, .vtbegenerated, legend, [data-testid="question-text"]';
    const controls = 'input[type=radio], input[type=checkbox], [role=radio], [role=checkbox], select, textarea, input[type=text], input:not([type]), input[type=number], [contenteditable=true][role=textbox]';
    return createFormQuestionAdapter({blocks, prompts, controls});
}
