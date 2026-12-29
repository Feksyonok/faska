function isOneCLearningPage() {
    const product = /1[сc]\s*:\s*электронное\s+обучение/iu;
    return [document.title, document.querySelector('meta[name="application-name"]')?.content,
        document.querySelector('meta[name="generator"]')?.content,
        document.querySelector('header h1, main h1, body > h1')?.textContent]
        .some(value => value && product.test(value));
}

function createOneCLearningAdapter() {
    const blocks = '[data-question-id], .test-question, .quiz-question, fieldset';
    const roots = '[data-question-id], .test-question, .quiz-question, form:is([action*="test" i], [action*="quiz" i])';
    const prompts = 'legend, [data-question-text], .question-text, .question-title, h2, h3';
    const controls = 'input[type=radio], input[type=checkbox], select, textarea, input[type=text], input[type=number], input:not([type])';
    return createFormQuestionAdapter({roots, blocks, prompts, controls});
}
