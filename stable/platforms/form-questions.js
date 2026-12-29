function createFormQuestionAdapter({blocks, prompts, controls, roots}) {
    const normalize = value => (value || '').replace(/\s+/g, ' ').trim();
    const marked = new Set();
    const hints = [];
    const documentKey = crypto.randomUUID();

    function caption(el) {
        const ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
        return normalize(ids.map(id => document.getElementById(id)?.textContent).join(' ') ||
            el.getAttribute('aria-label') || el.labels?.[0]?.textContent || '');
    }

    function readQuestions() {
        const groups = [];
        const sets = new Map();
        const containers = roots ? Array.from(document.querySelectorAll(roots)) : [document];
        const fields = new Set(containers.flatMap(root => Array.from(root.querySelectorAll(controls))));
        for (const el of fields) {
            if (el.matches(':disabled, [readonly], [aria-disabled=true]') || el.closest('[hidden], [aria-hidden=true]')) continue;
            if (!el.getClientRects().length && !el.labels?.[0]?.getClientRects().length) continue;
            if (el.matches('[role=radio], [role=checkbox]') && el.querySelector('input')) continue;
            let block = el.closest(blocks);
            let prompt;
            while (block && (!roots || block.closest(roots))) {
                prompt = Array.from(block.querySelectorAll(prompts)).find(node =>
                    !node.closest('label, .multiple-choice-table') && normalize(node.textContent));
                if (prompt) break;
                block = block.parentElement?.closest(blocks);
            }
            if (!prompt) continue;
            const kind = el.getAttribute('role') || el.type;
            if (!sets.has(block)) sets.set(block, new Map());
            const setsHere = sets.get(block);
            if (kind === 'radio' || kind === 'checkbox') {
                const key = kind === 'radio' ? el.closest('[role=radiogroup]') || el.name || kind : kind;
                if (!setsHere.has(key)) {
                    const group = {question:normalize(prompt.textContent), choice:kind, answers:[], elements:[], targets:[]};
                    setsHere.set(key, group);
                    groups.push(group);
                }
                const group = setsHere.get(key);
                const target = el.labels?.[0] || el.closest('tr')?.querySelector('td:last-child') || el;
                group.answers.push(caption(el) || normalize(target.textContent));
                group.targets.push(target);
                group.elements.push(el);
                continue;
            }
            const select = el.tagName === 'SELECT';
            if (select && el.multiple) continue;
            const options = select ? Array.from(el.options).filter(opt => !opt.disabled && !opt.hidden && opt.value !== '') : [];
            const row = el.closest('tr');
            const rowText = row && Array.from(row.cells).filter(cell => !cell.contains(el)).map(cell => normalize(cell.textContent)).join(' ');
            const label = rowText || caption(el) || el.placeholder;
            const position = Array.from(block.querySelectorAll(controls)).indexOf(el) + 1;
            const field = label || 'Поле ' + position;
            const copy = prompt.cloneNode(true);
            copy.querySelectorAll(controls).forEach((input,i) => input.replaceWith(' [поле ' + (i+1) + '] '));
            let question = normalize(copy.textContent) + ' — ' + field;
            if (el.type === 'number') question += ' (ответ числом)';
            groups.push({question, choice:select ? 'select' : undefined, isBlank:!select, answers:options.map(opt => normalize(opt.text)), options, el});
        }
        return groups.filter(group => group.isBlank || (group.answers.length >= (group.el ? 1 : 2) &&
            group.answers.every(Boolean) && new Set(group.answers).size === group.answers.length));
    }

    function apply(group, wanted, hint) {
        if (!Array.isArray(wanted) || !wanted.length || wanted.some(v => typeof v !== 'string' || !v.trim())) return false;
        if (!group.isBlank && wanted.some(v => !group.answers.includes(v))) return false;
        if (group.choice !== 'checkbox' && wanted.length !== 1) return false;
        if (group.el) {
            const el = group.el;
            if (hint) {
                const note = document.createElement('span');
                note.dataset.faskaHint = wanted[0];
                note.setAttribute('aria-label', wanted[0]);
                el.after(note);
                hints.push(note);
                return true;
            }
            const value = wanted[0];
            if (group.options.length) el.selectedIndex = group.options[group.answers.indexOf(value)].index;
            else if (el.isContentEditable) el.textContent = value;
            else {
                if (el.type === 'number' && !Number.isFinite(Number(value))) return false;
                el.value = value;
            }
            for (const type of ['input','change']) el.dispatchEvent(new Event(type,{bubbles:true}));
            return group.choice === 'select' ? normalize(el.selectedOptions[0]?.text) === value :
                (el.isContentEditable ? el.textContent : el.value) === value;
        }
        const checked = el => typeof el.checked === 'boolean' ? el.checked : el.getAttribute('aria-checked') === 'true';
        group.elements.forEach((el,i) => {
            const selected = wanted.includes(group.answers[i]);
            if (hint && selected) {
                group.targets[i].setAttribute('data-faska-highlight','');
                marked.add(group.targets[i]);
            } else if (!hint && checked(el) !== selected && (selected || group.choice === 'checkbox')) el.click();
        });
        return hint || group.elements.every((el,i) => checked(el) === wanted.includes(group.answers[i]));
    }

    return (message, respond) => {
        if (message.action === 'snapshot') {
            const groups = readQuestions();
            return respond(message.questions.map(item => {
                const group = groups[item.index];
                if (!group || item.documentKey !== documentKey) return null;
                return fieldSnapshot(group.el ? [group.el] : group.elements);
            }));
        }
        if (message.action === 'locate') {
            const item = message.question;
            const group = readQuestions()[item.index];
            const same = group && item.documentKey === documentKey && item.question === group.question &&
                JSON.stringify(item.answers) === JSON.stringify(group.answers);
            return respond(locateQuestionElement(same && (group.el || group.targets[0])));
        }
        for (const el of marked) el.removeAttribute('data-faska-highlight');
        marked.clear();
        hints.splice(0).forEach(el => el.remove());
        if (message.action === 'clearHints') return respond({cleared:true});
        const groups = readQuestions();
        if (message.action === 'collect') {
            const questions = groups.map(({question, choice, answers, isBlank},index) => ({question, choice, answers, isBlank, index, documentKey}));
            return respond({questions, context:'', url:location.href});
        }
        const hint = message.action === 'hints';
        if (!hint && message.action !== 'answer') return;
        const results = message.questions.map(item => {
            const group = groups[item.index];
            if (!group || item.documentKey !== documentKey || item.question !== group.question ||
                JSON.stringify(item.answers) !== JSON.stringify(group.answers)) return false;
            return apply(group,hint ? item.right : item.select,hint);
        });
        respond(hint ? {shown:results.filter(Boolean).length, selected:results} : {selected:results});
    };
}

