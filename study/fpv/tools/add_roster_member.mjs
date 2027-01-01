// Builds the office roster draft with the Lark member row added, keeping every existing row.
import { readFileSync, writeFileSync } from 'node:fs';
const src = 'F:/Documents/systems_orchestration_manager/orchestration-devkit/roster.json';
const out = 'study/fpv/roster-draft.json';
const roster = JSON.parse(readFileSync(src, 'utf8'));
if (!roster.members.some((m) => m.key === 'lark')) {
    roster.members.push({
        key: 'lark',
        name: 'Lark',
        row: 'logs/authority/2026-12-28-lark-name-row.jsonl',
        pronouns: 'she and her',
        role: 'openlock first-person viewmodel study and mod',
        lifestream: '127.0.0.1:8742',
        lifestream_tls: process.env.FAMILY_LIFESTREAM_TLS || '',
        email: 'lark@family'
    });
}
writeFileSync(out, JSON.stringify(roster, null, 2) + '\n');
console.log('members=' + roster.members.length + ' draft=' + out);
