const swaggerParser = require('@apidevtools/swagger-parser');
const YAML = require('yaml');

const {
  hasEmptyProperty,
  convertGlobPaths,
  extractAnnotations,
  mergeDeep,
  extractYamlFromJsDoc,
  isTagPresentInTags,
  parseJsDocComment
} = require('./utils');

/**
 * Prepare the swagger/openapi specification object.
 * @see https://github.com/OAI/OpenAPI-Specification/tree/master/versions
 * @param {object} definition - The `definition` or `swaggerDefinition` from options.
 * @returns {object} swaggerObject
 */
const prepare = (definition) => {
  const swaggerObject = JSON.parse(JSON.stringify(definition));
  const specificationTemplate = {
    v2: ['paths', 'definitions', 'responses', 'parameters', 'securityDefinitions'],
    v3: ['paths', 'definitions', 'responses', 'parameters', 'securityDefinitions', 'components'],
    v4: ['components', 'channels']
  };

  const getVersion = () => {
    if (swaggerObject.asyncapi) {
      return 'v4';
    }

    if (swaggerObject.openapi) {
      return 'v3';
    }

    if (swaggerObject.swagger) {
      return 'v2';
    }

    swaggerObject.swagger = '2.0';
    return 'v2';
  };

  const version = getVersion();

  specificationTemplate[version].forEach((property) => {
    swaggerObject[property] = swaggerObject[property] || {};
  });

  swaggerObject.tags = swaggerObject.tags || [];

  return swaggerObject;
};

/**
 * @param {object} swaggerObject
 * @param {string} [ext] - File extension
 * @returns {string|object}
 */
const format = (swaggerObject, ext) => {
  if (ext === '.yml' || ext === '.yaml') {
    return YAML.stringify(swaggerObject);
  }
  return swaggerObject;
};

/**
 * OpenAPI specification validator does not accept empty values for a few properties.
 * Solves validator error: "Schema error should NOT have additional properties"
 * @param {object} swaggerObject
 * @returns {object} swaggerObject
 */
const clean = (swaggerObject) => {
  for (const prop of ['definitions', 'responses', 'parameters', 'securityDefinitions']) {
    if (hasEmptyProperty(swaggerObject[prop])) {
      delete swaggerObject[prop];
    }
  }

  return swaggerObject;
};

/**
 * Parse the swagger object and remove useless properties if necessary.
 *
 * @param {object} swaggerObject - Swagger object from parsing the api files.
 * @returns {Promise<object|string>} The specification.
 */
const finalize = async (swaggerObject, options) => {
  let specification = swaggerObject;

  try {
    const api = await swaggerParser.parse(swaggerObject);
    specification = api;
  } catch {
    // Swallow errors => this is the current behavior
  }

  if (specification.openapi) {
    specification = clean(specification);
  }

  return format(specification, options.format);
};

/**
 * @param {object} swaggerObject
 * @param {object} annotation
 * @param {string} property
 */
const organize = (swaggerObject, annotation, property) => {
  // Root property on purpose.
  // @see https://github.com/OAI/OpenAPI-Specification/blob/master/proposals/002_Webhooks.md#proposed-solution
  if (property === 'x-webhooks') {
    swaggerObject[property] = mergeDeep(swaggerObject[property], annotation[property]);
  }

  // Other extensions can be in varying places depending on different vendors and opinions.
  // The following return makes it so that they are not put in `paths` in the last case.
  // New specific extensions will need to be handled on case-by-case if to be included in `paths`.
  if (property.startsWith('x-')) return;

  const commonProperties = [
    'components',
    'consumes',
    'produces',
    'paths',
    'schemas',
    'securityDefinitions',
    'responses',
    'parameters',
    'definitions',
    'channels'
  ];
  if (commonProperties.includes(property)) {
    for (const definition of Object.keys(annotation[property])) {
      swaggerObject[property][definition] = mergeDeep(
        swaggerObject[property][definition],
        annotation[property][definition]
      );
    }
  } else if (property === 'security') {
    const { security } = annotation;
    if (Array.isArray(security)) {
      swaggerObject.security = (swaggerObject.security || []).concat(security);
    }
  } else if (property === 'tags') {
    const { tags } = annotation;

    if (Array.isArray(tags)) {
      for (const tag of tags) {
        if (!isTagPresentInTags(tag, swaggerObject.tags)) {
          swaggerObject.tags.push(tag);
        }
      }
    } else if (!isTagPresentInTags(tags, swaggerObject.tags)) {
      swaggerObject.tags.push(tags);
    }
  } else {
    // Paths which are not defined as "paths" property, starting with a slash "/"
    swaggerObject.paths[property] = mergeDeep(swaggerObject.paths[property], annotation[property]);
  }
};

/**
 * @param {array} yamlDocsAnchors
 * @param {array} yamlDocsErrors
 * @param {array} yamlDocsReady
 * @param {string} annotation
 * @param {string} filePath
 */
const parseYamlDocument = (yamlDocsAnchors, yamlDocsErrors, yamlDocsReady, annotation, filePath) => {
  const parsed = Object.assign(YAML.parseDocument(annotation), {
    filePath,
    srcAnnotation: annotation
  });
  // yaml 2 has no document-level anchor list, and an alias to another document's anchor is no parse error, so walk the nodes for both.
  const anchors = [];
  const aliases = [];
  YAML.visit(parsed, {
    Node(_, node) {
      if (node.anchor) anchors.push(node.anchor);
    },
    Alias(_, node) {
      aliases.push(node.source);
    }
  });
  parsed.missingAliases = [...new Set(aliases.filter((alias) => !anchors.includes(alias)))];

  if (anchors.length) {
    for (const anchor of anchors) {
      yamlDocsAnchors.set(anchor, parsed);
    }
  } else if ((parsed.errors && parsed.errors.length) || parsed.missingAliases.length) {
    // console.log(filePath, parsed.errors);
    // Attach the relevent yaml section to the error for verbose logging
    parsed.errors.forEach((err) => {
      err.annotation = annotation;
    });
    yamlDocsErrors.push(parsed);
  } else {
    yamlDocsReady.push(parsed);
  }
};

/**
 * @param {object} options
 * @returns {Promise<object|string>} swaggerObject
 */
const build = async (options) => {
  // Get input definition and prepare the specification's skeleton
  const definition = options.swaggerDefinition || options.definition;
  const specification = prepare(definition);
  const yamlDocsAnchors = new Map();
  const yamlDocsErrors = [];
  const yamlDocsReady = [];

  for (const filePath of convertGlobPaths(options.apis)) {
    try {
      const { yaml: yamlAnnotations, jsdoc: jsdocAnnotations } = extractAnnotations(filePath, options.encoding);

      yamlAnnotations.forEach((annotation) =>
        parseYamlDocument(yamlDocsAnchors, yamlDocsErrors, yamlDocsReady, annotation, filePath)
      );

      jsdocAnnotations.forEach((annotation) => {
        const jsDocComment = parseJsDocComment(annotation);
        const yamlAnnotations = extractYamlFromJsDoc(jsDocComment);
        yamlAnnotations.forEach((annotation) =>
          parseYamlDocument(yamlDocsAnchors, yamlDocsErrors, yamlDocsReady, annotation, filePath)
        );
      });
    } catch (err) {
      if (options.failOnErrors) {
        console.error(`Error parsing ${filePath}: ${err.message}`);
        throw new Error(err.message, { cause: err });
      }
    }
  }

  if (yamlDocsErrors.length) {
    for (const docWithErr of yamlDocsErrors) {
      const anchorAnnotation = [];
      const unresolved = [];
      for (const alias of docWithErr.missingAliases) {
        const anchor = yamlDocsAnchors.get(alias);
        if (anchor) {
          anchorAnnotation.push(anchor.toString());
        } else {
          unresolved.push(alias);
        }
      }

      // A document that only lacked anchors defined elsewhere is rebuilt with them in front; one with its own errors stays out.
      if (!docWithErr.errors.length && !unresolved.length) {
        const originalString = docWithErr.srcAnnotation;
        const newDocument = `${anchorAnnotation.join('\n')}\n${originalString}`;
        yamlDocsReady.push(YAML.parseDocument(newDocument));
      }
      for (const alias of unresolved) {
        const error = new Error(`Aliased anchor not found: ${alias}`);
        error.name = 'YAMLReferenceError';
        error.annotation = docWithErr.srcAnnotation;
        docWithErr.errors.push(error);
      }
    }

    // Format errors into a printable/throwable string
    const errReport = yamlDocsErrors
      .filter((doc) => doc.errors.length)
      .map(({ errors, filePath }) => {
        let str = `Error in ${filePath} :\n`;
        if (options.verbose) {
          str += errors
            .map((e) => `${e.toString()}\nImbedded within:\n\`\`\`\n  ${e.annotation.replace(/\n/g, '\n  ')}\n\`\`\``)
            .join('\n');
        } else {
          str += errors.map((e) => e.toString()).join('\n');
        }
        return str;
      })
      .filter((error) => !!error);

    if (errReport.length) {
      if (options.failOnErrors) {
        throw new Error(errReport);
      }
      // Place to provide feedback for errors. Previously throwing, now reporting only.
      console.info('Not all input has been taken into account at your final specification.');

      console.error(`Here's the report: \n\n\n ${errReport}`);
    }
  }

  for (const document of yamlDocsReady) {
    const parsedDoc = document.toJSON();
    for (const property in parsedDoc) {
      organize(specification, parsedDoc, property);
    }
  }

  return await finalize(specification, options);
};

module.exports = { prepare, build, organize, finalize, format };
