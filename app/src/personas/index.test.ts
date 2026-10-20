import { describe, expect, it } from '@jest/globals';
import {
  DEFAULT_PERSONA_ID,
  MAX_PERSONA_SYSTEM_PROMPT_CHARS,
  PERSONAS,
  expandSlashCommand,
  getSlashCommandProblem,
  isPersonaId,
} from './index';
import type { PersonaId } from '../types';

const EXPECTED_IDS: PersonaId[] = [
  'general',
  'health',
  'psychological',
  'philosophy',
  'grammar',
  'study',
  'code',
  'translate',
];

describe('personas catalog', () => {
  it('covers every known persona id exactly once', () => {
    expect(Object.keys(PERSONAS).sort()).toEqual([...EXPECTED_IDS].sort());
  });

  it('gives every persona complete, model-sized metadata', () => {
    for (const [id, persona] of Object.entries(PERSONAS)) {
      expect(persona.id).toBe(id);
      expect(persona.label.trim().length).toBeGreaterThan(0);
      expect(persona.description.trim().length).toBeGreaterThan(0);
      expect(persona.icon.trim().length).toBeGreaterThan(0);
      expect(typeof persona.prefersGrounding).toBe('boolean');
      // Search mode is on by default for every convo; the globe toggle opts out.
      expect(persona.prefersGrounding).toBe(true);
      // Full prompt (persona + house style) must fit small context windows.
      expect(persona.systemPrompt.length).toBeGreaterThan(0);
      expect(persona.systemPrompt.length).toBeLessThanOrEqual(MAX_PERSONA_SYSTEM_PROMPT_CHARS);
      expect(persona.systemPrompt).toContain('How to write every reply');
      // Starter chips shown on an empty chat.
      expect(persona.suggestedPrompts).toHaveLength(4);
      expect(new Set(persona.suggestedPrompts).size).toBe(4);
      for (const prompt of persona.suggestedPrompts) {
        expect(prompt.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('defaults to a persona that exists', () => {
    expect(PERSONAS[DEFAULT_PERSONA_ID]).toBeDefined();
  });

  it('recognizes exactly the known persona ids', () => {
    for (const id of EXPECTED_IDS) expect(isPersonaId(id)).toBe(true);
    for (const bad of ['not-a-persona', '', 'toString', 'General', null, undefined, 42, {}]) {
      expect(isPersonaId(bad)).toBe(false);
    }
  });
});

describe('slash commands', () => {
  it('expands a known command with args', () => {
    expect(expandSlashCommand('/tldr some long text')).toContain('some long text');
  });

  it('flags bare and unknown commands instead of sending them literally', () => {
    expect(getSlashCommandProblem('/summarize')).toMatchObject({ kind: 'missing-args' });
    expect(getSlashCommandProblem('/summarize   ')?.hint).toContain('Usage:');
    expect(getSlashCommandProblem('/frobnicate hello')).toMatchObject({
      kind: 'unknown-command',
    });
    expect(getSlashCommandProblem('/frobnicate hello')?.hint).toContain('/summarize');
  });

  it('accepts ordinary text and complete commands', () => {
    expect(getSlashCommandProblem('hello there')).toBeNull();
    expect(getSlashCommandProblem('/summarize this article')).toBeNull();
    expect(getSlashCommandProblem('  /tldr spaced  ')).toBeNull();
  });
});
