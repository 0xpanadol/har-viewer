import { describe, expect, it } from 'vitest'
import { formatScript } from './script'

const withoutSpace = (text: string) => text.replace(/\s+/g, '')

/** Formats, and checks what has to be true for any script. */
function format(script: string): string {
  const formatted = formatScript(script)
  expect(withoutSpace(formatted)).toBe(withoutSpace(script))
  expect(formatScript(formatted)).toBe(formatted)
  return formatted
}

describe('formatScript', () => {
  it('puts each statement on its own line', () => {
    expect(format('var a=1,b;if(a){b()}else if(c)d();else{e()}for(var i=0;i<9;i++)f(i);while(x)y--')).toBe(
      `var a = 1, b;
if (a) {
  b()
} else if (c) d();
else {
  e()
}
for (var i = 0; i < 9; i++) f(i);
while (x) y--`,
    )
    expect(format('do{z()}while(q);try{a()}catch(e){}finally{b}l:for(;;){continue l}')).toBe(
      `do {
  z()
} while (q);
try {
  a()
} catch (e) {} finally {
  b
}
l: for (;;) {
  continue l
}`,
    )
    expect(format('switch(a){case 1:case"2":b();break;default:c()}')).toBe(
      `switch (a) {
  case 1:
  case "2":
    b();
    break;
  default:
    c()
}`,
    )
  })

  it('knows classes, modules and functions of all kinds', () => {
    expect(format('class A extends B{static #p=1;get x(){return this.#p}async*y(){}static{z()}}'))
      .toBe(`class A extends B {
  static #p = 1;
  get x() {
    return this.#p
  }
  async *y() {}
  static {
    z()
  }
}`)
    expect(format('import a,{b as c}from"d";export default{n:"x",f(){return{a:1,b:[1,2]}}}')).toBe(
      `import a, { b as c } from "d";
export default {
  n: "x",
  f() {
    return { a: 1, b: [1, 2] }
  }
}`,
    )
    expect(format('const f=async(a,{b,c:[d]}={})=>{for await(const x of y)yield*x}')).toBe(
      `const f = async (a, { b, c: [d] } = {}) => {
  for await (const x of y) yield* x
}`,
    )
  })

  it('splits up what is too long for a line', () => {
    expect(
      format(
        'a.b(1).then(function(e){return e.json()}).then(e=>e.data.items.filter(t=>t.active)).catch(console.error)',
      ),
    ).toBe(`a.b(1)
  .then(function (e) {
    return e.json()
  })
  .then(e => e.data.items.filter(t => t.active))
  .catch(console.error)`)
    expect(
      format(
        'var veryLongVariableName=anotherFunction(withAnArgument,andAnother,andYetAnotherOne,{key:value});',
      ),
    ).toBe(`var veryLongVariableName = anotherFunction(
  withAnArgument,
  andAnother,
  andYetAnotherOne,
  { key: value }
);`)
    expect(format('!function(e){e()}(window),void 0===a&&(a={}),a.b=function(){return 1}')).toBe(
      `!function (e) {
  e()
}(window),
void 0 === a && (a = {}),
a.b = function () {
  return 1
}`,
    )
  })

  it('tells regular expressions from divisions, and keeps operators apart', () => {
    expect(format('x=a/b/c;y=/[/]\\/(?:a)/gi.test(z);if(a)/b/.c()')).toBe(
      'x = a / b / c;\ny = /[/]\\/(?:a)/gi.test(z);\nif (a) /b/.c()',
    )
    expect(format('a=+b- -c+ +d;i++ +j;1 .toFixed();a?.b?.[c]??d')).toBe(
      'a = +b - -c + +d;\ni++ + j;\n1 .toFixed();\na?.b?.[c] ?? d',
    )
    expect(format('`a${b+`${c}`} d`')).toBe('`a${b + `${c}`} d`')
  })

  it('leaves line breaks that end a statement where they are', () => {
    expect(format('a\n(b)\nlet c=1\n++d\nreturn\ne')).toBe('a(b)\nlet c = 1\n++d\nreturn\ne')
  })

  it('keeps comments with what they are about', () => {
    expect(format('a();// one\nb();/* two */c();/**\n * three\n */d()/* four */')).toBe(
      `a(); // one
b();
/* two */
c();
/**
 * three
 */
d() /* four */`,
    )
  })

  it('takes what is cut off or no script at all, whatever that turns into', () => {
    for (const text of ['if(a){', '}}}', '"abc', '`${', '/* a', 'a ? b', '<p>Hi</p>', '#!/bin/sh\na', ''])
      expect(withoutSpace(formatScript(text)), text).toBe(withoutSpace(text))
  })

  it('formats part of a text, further in', () => {
    expect(formatScript('<p>if(a){b()}</p>', { from: 3, to: 13, depth: 2 })).toBe(
      'if (a) {\n      b()\n    }',
    )
  })
})
