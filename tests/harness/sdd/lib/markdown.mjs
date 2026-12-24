// Small readers for the artefacts the skills write.
export function metaTable(md) {
    const meta = {};
    for (const m of md.matchAll(/^\|\s*\*\*(.+?)\*\*\s*\|\s*(.*?)\s*\|\s*$/gm)) meta[m[1].trim()] = m[2].trim();
    return meta;
}

export function headings(md) {
    return [...md.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1].trim());
}

export function acIds(md) {
    return [...new Set([...md.matchAll(/\*\*(AC-\d+)\*\*/g)].map((m) => m[1]))];
}
