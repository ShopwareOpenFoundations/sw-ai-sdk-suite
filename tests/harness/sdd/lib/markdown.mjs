// Small readers for the artefacts the skills write.
export function metaTable(md) {
    const meta = {};
    for (const m of md.matchAll(/^\|\s*\*\*(.+?)\*\*\s*\|\s*(.*?)\s*\|\s*$/gm)) meta[m[1].trim()] = m[2].trim();
    return meta;
}

export function acIds(md) {
    return [...new Set([...md.matchAll(/\*\*(AC-\d+)\*\*/g)].map((m) => m[1]))];
}

// A question without options (a verification gap the run cannot close by itself) gets the answer a user would give.
const FREE = '"no preference: decide from the installed code and the docs, record it as an assumption the AC test proves, and close the question"';

// The document's open questions and a fixed answer for each: the recommended option, else the first.
export function openQuestions(text) {
    const s = text.split(/^## \d+\. Open Questions\s*$/m)[1]?.split(/^## /m)[0] ?? '';
    // A question opens with **Q-n** or **Q-n · Title.** (Codex). An answered question may stay in the section: it carries [x] on one option or an own-answer line.
    return [...s.matchAll(/^\*\*(Q-\d+)\b[^*\n]*\*\*([\s\S]*?)(?=^\*\*Q-\d+\b|(?![\s\S]))/gm)].filter((m) => !/^- \[x\]/im.test(m[2])).map((m) => {
        const opts = [...m[2].matchAll(/^- \[ \] ([A-Z]):(.*)$/gm)];
        const rec = opts.find((o) => /\(recommended\)/i.test(o[2]));
        return { id: m[1], answer: (rec ?? opts[0])?.[1] ?? FREE };
    });
}
