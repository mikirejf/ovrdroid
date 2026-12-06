import { describe, expect, test } from 'bun:test';

import { alignTokens, classBodyIn, classHeaderIn, methodIn, translate } from '../align.ts';

const FIXTURE =
  'async callTool(t,r){let p=this.servers[t];try{return await p.client.callTool({name:r},fo)}catch(A){if(It(A))this.notify(t);throw A}}';

describe('alignTokens', () => {
  test('a pure rename is the same code', () => {
    const renamed = FIXTURE.replaceAll('fo', 'Rs').replaceAll('It', 'Qo').replaceAll('A', 'N');
    const alignment = alignTokens(FIXTURE, renamed);

    expect(alignment.hunks).toEqual([]);
    expect(alignment.renames.get('Qo')).toBe('It');
  });

  test('an inserted guard is one change, shown in fixture names', () => {
    const bundle =
      'async callTool(i,u){let p=this.servers[i];if(this.shuttingDown)throw Error(i);try{return await p.client.callTool({name:u},Rs)}catch(N){if(Qo(N))this.notify(i);throw N}}';
    const { hunks, renames } = alignTokens(FIXTURE, bundle);

    expect(hunks).toHaveLength(1);
    expect(hunks[0]?.fixture).toBe('');
    expect(hunks[0]?.bundle).toContain('if(this.shuttingDown)throw Error(t)');
    expect(renames.get('Qo')).toBe('It');
  });
});

describe('translate', () => {
  test('lists names nothing mapped, split by whether the fixture already uses them', () => {
    const translation = translate(
      'async check(t){return It(t)}',
      'async check(i){return ch(Qo(i),t)}',
      new Map([
        ['i', 't'],
        ['Qo', 'It'],
      ]),
    );

    expect(translation.text).toBe('async check(t){return ch(It(t),t)}');
    expect(translation.added).toEqual(['ch']);
    expect(translation.reused).toEqual(['t']);
  });
});

describe('methodIn', () => {
  test('cuts one method, past braces inside strings, templates and default arguments', () => {
    const module = `class Ft{async a(t,o={}){let s="}",l=\`\${t}}\`;if(t){return s}}async b(){}}`;

    expect(methodIn(module, 'a')).toBe(`async a(t,o={}){let s="}",l=\`\${t}}\`;if(t){return s}}`);
    expect(methodIn(module, 'missing')).toBeUndefined();
  });

  test('cuts a method that is not async, and skips calls of the same name', () => {
    const module = 'class Ft{a(){return this.b(1)}b(t){return t}}';

    expect(methodIn(module, 'b')).toBe('b(t){return t}');
  });
});

describe('classBodyIn', () => {
  const sub = 'class Sub extends Ft{callTool(s,u){return super.callTool(this.i(s,u),u)}}';
  const hub = 'class Ft{x=1;async retryServer(t){return{a:"}"}}async callTool(t){return t}}';

  test('cuts the whole class around the member, and no neighbouring class', () => {
    const module = `var a=1;${hub}${sub}`;

    expect(classBodyIn(module, 'async retryServer(')).toBe(hub);
    expect(classBodyIn('var a=1;', 'async retryServer(')).toBeUndefined();
  });

  test('a subclass method of the same name before the hub class never wins', () => {
    const module = `${sub}${hub}`;
    const body = classBodyIn(module, 'async retryServer(') ?? '';

    expect(methodIn(module, 'callTool')).toBe(
      'callTool(s,u){return super.callTool(this.i(s,u),u)}',
    );
    expect(methodIn(body, 'callTool')).toBe('async callTool(t){return t}');
  });
});

describe('classHeaderIn', () => {
  test('cuts from the class keyword through the constructor that precedes the member', () => {
    const module =
      'var x=1;class Ft{servers=G();constructor({logger:s}){this.logger=s}async retryServer(t){}}';

    expect(classHeaderIn(module, 'async retryServer(')).toBe(
      'class Ft{servers=G();constructor({logger:s}){this.logger=s}',
    );
  });
});
