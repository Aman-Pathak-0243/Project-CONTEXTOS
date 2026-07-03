import { describe, expect, it } from 'vitest';
import { aContextObject } from '@test-support/context-object-builder';
import { toRecord } from '../context-object-record';
import {
  contextRecordToBind,
  contextRecordToFtsBind,
  rowToContextRecord,
} from './sqlite-statements';

/** Simulate what SELECT * returns for a record written through contextRecordToBind. */
function asSelectedRow(record: ReturnType<typeof toRecord>): Record<string, unknown> {
  const bind = contextRecordToBind(record);
  return {
    id: bind['$id'],
    title: bind['$title'],
    body: bind['$body'],
    tags: bind['$tags'],
    relationships: bind['$relationships'],
    provenance_source: bind['$provenanceSource'],
    provenance_captured_at: bind['$provenanceCapturedAt'],
    provenance_rationale: bind['$provenanceRationale'],
    status: bind['$status'],
    created_at: bind['$createdAt'],
    updated_at: bind['$updatedAt'],
    search_text: bind['$searchText'],
  };
}

describe('sqlite row ↔ ContextRecord mapping', () => {
  it('round-trips a full record through bind parameters and row reconstruction', () => {
    const record = toRecord(
      aContextObject({
        id: 'ctx-1',
        title: 'Database indexing',
        body: 'covering indexes',
        tags: ['storage', 'perf'],
        relationships: [{ kind: 'depends-on', targetId: 'ctx-2' }],
        rationale: 'read-heavy tables',
      }),
    );
    expect(rowToContextRecord(asSelectedRow(record))).toEqual(record);
  });

  it('omits the rationale key (not undefined) when the row has NULL rationale', () => {
    const record = toRecord(aContextObject({ id: 'ctx-1' }));
    const roundTripped = rowToContextRecord(asSelectedRow(record));
    expect(roundTripped).toEqual(record);
    expect(roundTripped !== null && 'provenanceRationale' in roundTripped).toBe(false);
  });

  it('indexes tags as space-joined text in the FTS projection', () => {
    const record = toRecord(aContextObject({ id: 'ctx-1', tags: ['alpha', 'beta'] }));
    expect(contextRecordToFtsBind(record)['$tags']).toBe('alpha beta');
  });

  it('folds FTS-projected text with the shared tokenizer normalisation (recall parity)', () => {
    const record = toRecord(
      aContextObject({ id: 'ctx-1', title: 'ﬁnance Café', body: 'ｄａｔａｂａｓｅ' }),
    );
    const bind = contextRecordToFtsBind(record);
    expect(bind['$title']).toBe('finance cafe');
    expect(bind['$body']).toBe('database');
  });

  it('returns null for structurally corrupt rows instead of throwing', () => {
    const record = toRecord(aContextObject({ id: 'ctx-1' }));
    const good = asSelectedRow(record);
    expect(rowToContextRecord(null)).toBeNull();
    expect(rowToContextRecord('not a row')).toBeNull();
    expect(rowToContextRecord({ ...good, id: 42 })).toBeNull();
    expect(rowToContextRecord({ ...good, tags: 'not-json' })).toBeNull();
    expect(rowToContextRecord({ ...good, tags: JSON.stringify([1, 2]) })).toBeNull();
    expect(
      rowToContextRecord({ ...good, relationships: JSON.stringify([{ kind: 'x' }]) }),
    ).toBeNull();
  });
});
