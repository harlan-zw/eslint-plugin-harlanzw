import { run } from './_test'
import rule, { RULE_NAME } from './zod-no-unchecked-custom'

run({
  name: RULE_NAME,
  rule,
  valid: [
    `import { z } from 'zod'\nz.custom<Row>(isRow)`,
    `import { z } from 'zod'\nz.string()`,
    `const z = own()\nz.custom()`,
  ],
  invalid: [
    { code: `import { z } from 'zod'\nz.custom<Row>()`, errors: [{ messageId: 'unchecked' }] },
    { code: `import * as z from 'zod/v4'\nz.custom<Row>()`, errors: [{ messageId: 'unchecked' }] },
    { code: `import { custom } from 'zod'\ncustom<Row>()`, errors: [{ messageId: 'unchecked' }] },
  ],
})
