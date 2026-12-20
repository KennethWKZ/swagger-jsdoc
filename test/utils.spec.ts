import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as utils from '../src/utils.js';

describe('Utilities module', () => {
  describe('convertGlobPaths', () => {
    it("sorts each pattern's matches and keeps the patterns in the caller's order", () => {
      const root = mkdtempSync(join(tmpdir(), 'swagger-jsdoc-glob-'));
      try {
        mkdirSync(join(root, 'routes/a'), { recursive: true });
        mkdirSync(join(root, 'models'), { recursive: true });
        for (const file of ['routes/z.js', 'routes/a/b.js', 'routes/m.js', 'models/y.js', 'models/c.js']) {
          writeFileSync(join(root, file), '');
        }

        const paths = utils.convertGlobPaths([`${root}/routes/**/*.js`, `${root}/models/*.js`]);

        expect(paths).toEqual(
          ['routes/a/b.js', 'routes/m.js', 'routes/z.js', 'models/c.js', 'models/y.js'].map((file) => join(root, file))
        );
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });
  });

  describe('hasEmptyProperty', () => {
    it('identifies object with an empty object or array as property', () => {
      const invalidA = { foo: {} };
      const invalidB = { foo: [] };
      const validA = { foo: { bar: 'baz' } };
      const validB = { foo: ['¯_(ツ)_/¯'] };
      const validC = { foo: '¯_(ツ)_/¯' };

      expect(utils.hasEmptyProperty(invalidA)).toBe(true);
      expect(utils.hasEmptyProperty(invalidB)).toBe(true);
      expect(utils.hasEmptyProperty(validA)).toBe(false);
      expect(utils.hasEmptyProperty(validB)).toBe(false);
      expect(utils.hasEmptyProperty(validC)).toBe(false);
    });
  });

  describe('extractAnnotations', () => {
    it('should extract jsdoc comments by default', () => {
      expect(utils.extractAnnotations(require.resolve('../examples/app/routes2.js'))).toEqual({
        yaml: [],
        jsdoc: [
          '/**\n   * @swagger\n   * /hello:\n   *   get:\n   *     description: Returns the homepage\n   *     responses:\n   *       200:\n   *         description: hello world\n   */'
        ]
      });
    });

    it('should extract data from YAML files', () => {
      expect(utils.extractAnnotations(require.resolve('../examples/app/parameters.yaml'))).toEqual({
        yaml: [
          'parameters:\n  username:\n    name: username\n    description: Username to use for login.\n    in: formData\n    required: true\n    type: string\n'
        ],
        jsdoc: []
      });

      expect(utils.extractAnnotations(require.resolve('../examples/app/parameters.yml'))).toEqual({
        yaml: [
          'parameters:\n  username:\n    name: username\n    description: Username to use for login.\n    in: formData\n    required: true\n    type: string\n'
        ],
        jsdoc: []
      });
    });

    it('should extract jsdoc comments from coffeescript files/syntax', () => {
      expect(utils.extractAnnotations(require.resolve('../examples/app/route.coffee'))).toEqual({
        yaml: [],
        jsdoc: [
          '/**\n* @swagger\n* /login:\n*   post:\n*     description: Login to the application\n*     produces:\n*       - application/json\n*/'
        ]
      });
    });

    it('should return empty arrays from empty coffeescript files/syntax', () => {
      expect(utils.extractAnnotations(require.resolve('./fixtures/empty-file.coffee'))).toEqual({
        yaml: [],
        jsdoc: []
      });
    });

    it('should extract jsdoc comments from empty javascript files/syntax', () => {
      expect(utils.extractAnnotations(require.resolve('./fixtures/empty-file.js'))).toEqual({
        yaml: [],
        jsdoc: []
      });
    });
  });
});
