import { mkdtempSync, rmSync, statSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'util';
import { exec } from 'child_process';

const sh = promisify(exec);
const dir = process.env.PWD;
const bin = `${dir}/bin/swagger-jsdoc.js`;
// Outputs of the example specs go here, so a test run never rewrites the tracked examples.
const out = mkdtempSync(join(tmpdir(), 'swagger-jsdoc-cli-'));

describe('CLI module', () => {
  it('help menu is default fallback when no arguments', async () => {
    const result = await sh(`${bin}`);
    expect(result.stdout).toMatchSnapshot();
  });

  it('help menu works', async () => {
    const result = await sh(`${bin} -h`);
    expect(result.stdout).toMatchSnapshot();
  });

  it('should require a definition file', async () => {
    const result = await sh(`${bin} wrongDefinition`);
    expect(result.stdout).toMatchSnapshot();
  });

  it('should require an info object in the definition', async () => {
    const result = await sh(`${bin} -d test/files/v2/empty_definition.cjs`);
    expect(result.stdout).toMatchSnapshot();
  });

  it('should require title and version in the info object', async () => {
    const result = await sh(`${bin} -d test/files/v2/wrong_definition.cjs`);
    expect(result.stdout).toMatchSnapshot();
  });

  it('should require arguments with jsDoc data about an API', async () => {
    const result = await sh(`${bin} -d examples/app/swaggerDefinition.cjs`);
    expect(result.stdout).toMatchSnapshot();
  });

  it('should create swagger.json by default when the API input is good', async () => {
    const result = await sh(`${bin} -d examples/app/swaggerDefinition.cjs examples/app/routes.js`);
    expect(result.stdout).toBe('Swagger specification is ready.\n');
    const specification = statSync('swagger.json');
    expect(specification.nlink).not.toBe(0);
  });

  it('should create swagger.json by default when the API input is from definition file', async () => {
    const result = await sh(`${bin} -d test/files/v2/api_definition.cjs examples/app/routes.js`);
    expect(result.stdout).toBe('Swagger specification is ready.\n');
    const specification = statSync('swagger.json');
    expect(specification.nlink).not.toBe(0);
  });

  it('should accept custom configuration for output specification', async () => {
    const result = await sh(`${bin} -d examples/app/swaggerDefinition.cjs examples/app/routes.js -o customSpec.json`);
    expect(result.stdout).toBe('Swagger specification is ready.\n');
    const specification = statSync('customSpec.json');
    expect(specification.nlink).not.toBe(0);
  });

  it('should create a YAML swagger spec when a custom output configuration with a .yaml extension is used', async () => {
    const result = await sh(`${bin} -d examples/app/swaggerDefinition.cjs -o customSpec.yaml examples/app/routes.js`);
    expect(result.stdout).toBe('Swagger specification is ready.\n');
    const specification = statSync('customSpec.yaml');
    expect(specification.nlink).not.toBe(0);
  });

  it('should allow a JavaScript definition file', async () => {
    const result = await sh(`${bin} -d test/files/v2/api_definition.cjs examples/app/routes.js`);
    expect(result.stdout).toBe('Swagger specification is ready.\n');
    const specification = statSync('swagger.json');
    expect(specification.nlink).not.toBe(0);
  });

  it('should allow a JSON definition file', async () => {
    const result = await sh(`${bin} -d test/files/v2/api_definition.json examples/app/routes.js`);
    expect(result.stdout).toBe('Swagger specification is ready.\n');
    const specification = statSync('swagger.json');
    expect(specification.nlink).not.toBe(0);
  });

  it('should allow a YAML definition file', async () => {
    const result = await sh(`${bin} -d test/files/v2/api_definition.yaml examples/app/routes.js`);
    expect(result.stdout).toBe('Swagger specification is ready.\n');
    const specification = statSync('swagger.json');
    expect(specification.nlink).not.toBe(0);
  });

  it('should reject definition file with invalid YAML syntax', async () => {
    const result = await sh(`${bin} -d test/files/v2/wrong_syntax.yaml`);
    expect(result.stdout).toMatchSnapshot();
  });

  it('should reject definition file with invalid JSON syntax', async () => {
    const result = await sh(`${bin} -d test/files/v2/wrong_syntax.json`);
    // Node 22 and later add the line and column to a JSON syntax error; the snapshot holds the part every supported Node prints.
    expect(result.stdout.replace(/ \(line \d+ column \d+\)/, '')).toMatchSnapshot();
  });

  it('should report YAML documents with errors', async () => {
    const result = await sh(`${bin} -d examples/app/swaggerDefinition.cjs test/files/v2/wrong-yaml-indentation.js`);

    expect(result.stdout).toContain('Not all input has been taken into account at your final specification.');
    expect(result.stderr).toMatchSnapshot();
  });

  it('should generate json final file from separated files', async () => {
    const result = await sh(
      `${bin} -d examples/eventDriven/asyncApiConfig.js examples/eventDriven/src/modules/**/*.yml -o ${join(out, 'customSpec.json')}`
    );

    expect(result.stdout).toMatchSnapshot();
    expect(statSync(join(out, 'customSpec.json')).size).toBeGreaterThan(0);
  });

  it('should generate yml final file from separated files', async () => {
    const result = await sh(
      `${bin} -d examples/eventDriven/asyncApiConfig.js examples/eventDriven/src/modules/**/*.yml -o ${join(out, 'customSpec.yml')}`
    );

    expect(result.stdout).toMatchSnapshot();
    expect(statSync(join(out, 'customSpec.yml')).size).toBeGreaterThan(0);
  });

  afterAll(() => {
    unlinkSync(`${dir}/swagger.json`);
    unlinkSync(`${dir}/customSpec.json`);
    unlinkSync(`${dir}/customSpec.yaml`);
    rmSync(out, { recursive: true, force: true });
  });
});
