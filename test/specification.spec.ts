import path from 'node:path';
import fs from 'node:fs';
import { vi } from 'vitest';

import * as specModule from '../src/specification.js';
import swaggerObject from './files/v2/swaggerObject.json';

const originalReadFileSync = fs.readFileSync;
let readFileSyncSpy;
describe('Specification module', () => {
  describe('build', () => {
    beforeEach(() => {
      readFileSyncSpy = vi.spyOn(fs, 'readFileSync');
    });

    afterEach(() => {
      readFileSyncSpy.mockRestore();
    });

    it('should be a function', () => {
      expect(typeof specModule.build).toBe('function');
    });

    it('should return right object', async () => {
      const result = await specModule.build({
        swaggerDefinition: {},
        apis: ['./**/*/external/*.yml']
      });

      expect(result).toEqual({
        swagger: '2.0',
        paths: {},
        definitions: {},
        responses: {
          api: {
            foo: { 200: { description: 'OK' } },
            bar: { 200: { description: 'OK' } }
          }
        },
        parameters: {},
        securityDefinitions: {},
        tags: []
      });
    });

    it('should not throw an error if file cannot be open, and failOnErrors is false', async () => {
      readFileSyncSpy.mockImplementation((filePath, options) => {
        if (filePath === path.resolve(__dirname, './files/v2/wrong_syntax.yaml')) {
          throw new Error('ENOENT: no such file or directory');
        }

        return originalReadFileSync(filePath, options);
      });

      const result = await specModule.build({
        swaggerDefinition: {},
        apis: [
          path.resolve(__dirname, './files/v2/wrong_syntax.yaml'),
          path.resolve(__dirname, './files/v2/api_definition.yaml')
        ],
        failOnErrors: false
      });

      expect(result).toEqual({
        swagger: '2.0',
        paths: {
          info: {
            title: 'Hello World',
            version: '1.0.0',
            description: 'A sample API'
          }
        },
        definitions: {},
        responses: {},
        parameters: {},
        securityDefinitions: {},
        tags: []
      });
    });

    it('should throw an error if file cannot be open, and failOnErrors is true', async () => {
      readFileSyncSpy.mockImplementation(() => {
        throw new Error('ENOENT: no such file or directory');
      });

      const config = {
        swaggerDefinition: {},
        apis: [path.resolve(__dirname, './files/v2/wrong_syntax.yaml')],
        failOnErrors: true
      };
      await expect(specModule.build(config)).rejects.toThrow();
    });

    it('should have filepath in error (yaml)', async () => {
      const config = {
        swaggerDefinition: {},
        apis: [path.resolve(__dirname, './files/v2/wrong_syntax.yaml')],
        failOnErrors: true
      };

      // Grab error, and remove duplicate spaces/linefeeds
      let errMsg = '';
      try {
        await specModule.build(config);
      } catch (err) {
        errMsg = `${err}`.replaceAll(/\s+/gi, ' ').replaceAll(/\n/gi, '').trim();
      }

      expect(errMsg).toEqual(
        `Error: Error in ${path.resolve(__dirname, './files/v2/wrong_syntax.yaml')} :` +
          ' YAMLParseError: Implicit keys need to be on a single line at line 2, column 13:' +
          ' !!!title: Hello World' +
          ' ^' +
          ' YAMLParseError: Could not resolve tag: !!!title: at line 2, column 3:' +
          ' info: !!!title: Hello World' +
          ' ^^^^^^^^^'
      );
    });

    it('should have filepath in error (jsdoc)', async () => {
      const config = {
        swaggerDefinition: {},
        apis: [path.resolve(__dirname, './files/v2/wrong-yaml-indentation.js')],
        failOnErrors: true
      };

      // Grab error, and remove duplicate spaces/linefeeds
      let errMsg = '';
      try {
        await specModule.build(config);
      } catch (err) {
        errMsg = `${err}`.replaceAll(/\s+/gi, ' ').replaceAll(/\n/gi, '').trim();
      }

      expect(errMsg).toEqual(
        `Error: Error in ${path.resolve(__dirname, './files/v2/wrong-yaml-indentation.js')} :` +
          ' YAMLParseError: All mapping items must start at the same column at line 3, column 1:' +
          ' - foo bar' +
          ' ^' +
          ' YAMLParseError: Implicit map keys need to be followed by map values at line 3, column 3:' +
          ' - foo bar' +
          ' ^^^'
      );
    });

    it('should support a flag for verbose errors', async () => {
      const config = {
        swaggerDefinition: {},
        apis: [path.resolve(__dirname, './files/v2/wrong-yaml-indentation.js')],
        failOnErrors: true,
        verbose: true
      };

      // Grab error, and remove duplicate spaces/linefeeds
      let errMsg = '';
      try {
        await specModule.build(config);
      } catch (err) {
        errMsg = `${err}`.replaceAll(/\s+/gi, ' ').replaceAll(/\n/gi, '').trim();
      }

      expect(errMsg).toEqual(
        `Error: Error in ${path.resolve(__dirname, './files/v2/wrong-yaml-indentation.js')} :` +
          ' YAMLParseError: All mapping items must start at the same column at line 3, column 1:' +
          ' - foo bar' +
          ' ^' +
          ' Imbedded within: ``` /invalid_yaml: - foo bar ```' +
          ' YAMLParseError: Implicit map keys need to be followed by map values at line 3, column 3:' +
          ' - foo bar ^^^' +
          ' Imbedded within: ``` /invalid_yaml: - foo bar ```'
      );
    });
  });

  describe('organize', () => {
    it('should be a function', () => {
      expect(typeof specModule.organize).toBe('function');
    });

    it('should handle "definitions"', () => {
      const annotation = {
        definitions: {
          testDefinition: {
            required: ['username', 'password'],
            properties: {
              username: {
                type: 'string'
              },
              password: {
                type: 'string'
              }
            }
          }
        }
      };
      specModule.organize(swaggerObject, annotation, 'definitions');
      expect(swaggerObject.definitions).toEqual({
        testDefinition: {
          required: ['username', 'password'],
          properties: {
            username: { type: 'string' },
            password: { type: 'string' }
          }
        }
      });
    });

    it('should handle "parameters"', () => {
      const annotation = {
        parameters: {
          testParameter: {
            name: 'limit',
            in: 'query',
            description: 'max records to return',
            required: true,
            type: 'integer',
            format: 'int32'
          }
        }
      };
      specModule.organize(swaggerObject, annotation, 'parameters');
      expect(swaggerObject.parameters).toEqual({
        testParameter: {
          name: 'limit',
          in: 'query',
          description: 'max records to return',
          required: true,
          type: 'integer',
          format: 'int32'
        }
      });
    });

    it('should handle "securityDefinitions"', () => {
      const annotation = {
        securityDefinitions: {
          basicAuth: {
            type: 'basic',
            description: 'HTTP Basic Authentication. Works over `HTTP` and `HTTPS`'
          }
        }
      };
      specModule.organize(swaggerObject, annotation, 'securityDefinitions');
      expect(swaggerObject.securityDefinitions).toEqual({
        basicAuth: {
          type: 'basic',
          description: 'HTTP Basic Authentication. Works over `HTTP` and `HTTPS`'
        }
      });
    });

    it('should handle "responses"', () => {
      const annotation = {
        responses: {
          IllegalInput: {
            description: 'Illegal input for operation.'
          }
        }
      };
      specModule.organize(swaggerObject, annotation, 'responses');
      expect(swaggerObject.responses).toEqual({
        IllegalInput: { description: 'Illegal input for operation.' }
      });
    });

    it('should place root-level "security" at root, not inside paths', () => {
      const v3Object = {
        openapi: '3.0.0',
        info: { title: 'Test', version: '1.0.0' },
        paths: {},
        components: {},
        tags: []
      };
      specModule.organize(v3Object, { security: [{ bearerAuth: [] }] }, 'security');

      // Original object didn't have security attribute on purpose, so this makes the type checking to fault
      // @ts-expect-error
      expect(v3Object.security).toEqual([{ bearerAuth: [] }]);
      expect((v3Object.paths as Record<string, unknown>).security).toBeUndefined();
    });

    it('should merge multiple root-level "security" annotations', () => {
      const v3Object = {
        openapi: '3.0.0',
        info: { title: 'Test', version: '1.0.0' },
        paths: {},
        components: {},
        tags: []
      };
      specModule.organize(v3Object, { security: [{ bearerAuth: [] }] }, 'security');
      specModule.organize(v3Object, { security: [{ apiKey: [] }] }, 'security');

      // Original object didn't have security attribute on purpose, so this makes the type checking to fault
      // @ts-expect-error
      expect(v3Object.security).toEqual([{ bearerAuth: [] }, { apiKey: [] }]);
    });
  });

  describe('format', () => {
    it('should not modify input object when no format specified', () => {
      expect(specModule.format({ foo: 'bar' })).toEqual({ foo: 'bar' });
    });

    it('should support yaml', () => {
      expect(specModule.format({ foo: 'bar' }, '.yaml')).toEqual('foo: bar\n');
      expect(specModule.format({ foo: 'bar' }, '.yml')).toEqual('foo: bar\n');
    });
  });
});
