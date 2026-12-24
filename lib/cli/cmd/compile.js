/* dendry
 * http://github.com/idmillington/dendry
 *
 * MIT License
 */
/*jshint indent:2 */
(function() {
  'use strict';

  var path = require('path');
  var async = require('async');
  var mkdirp = require('mkdirp');
  var fs = require('fs');

  var compiler = require('../../parsers/compiler');
  var infoParser = require('../../parsers/info');
  var utils = require('../utils');
  var parity = require('../parity');


  var ensureProject = function(data, callback) {
    utils.getProjectPath(data.project, function(err, projectDir) {
      if (err) {
        return callback(err);
      }
      data.projectDir = projectDir;
      data.sourceDir = path.join(projectDir, 'source');
      return callback(null, data);
    });
  };

  // Reads the language of the default source directory from info.dry.
  var readDefaultLanguage = function(data, callback) {
    var infoPath = path.join(data.sourceDir, 'info.dry');
    fs.readFile(infoPath, function(err, content) {
      if (err) {
        return callback(err);
      }
      infoParser.parseFromContent(
        infoPath, content.toString(),
        function(err, info) {
          if (err) {
            return callback(err);
          }
          data.defaultLang = info.language || null;
          return callback(null, data);
        });
    });
  };

  // Decides what has to be built: the default language, plus one build
  // per translation requested with --lang. Each build has its own source
  // directories and its own compiled file.
  var planBuilds = function(data, callback) {
    var langs;
    try {
      langs = utils.resolveLanguages(
        data.projectDir, data.lang, data.defaultLang
        );
    } catch (err) {
      return callback(err);
    }
    var outDir = path.join(data.projectDir, 'out');
    var multi = !!data.lang;

    data.builds = [{
      lang: data.defaultLang,
      isDefault: true,
      sourceDirs: [data.sourceDir],
      compiledPath: path.join(outDir, 'game.json'),
      // When translations are built, the default language is also
      // written under its tag, so every language has a file of the
      // same form.
      aliasPath: multi ?
        path.join(outDir, 'game_' + data.defaultLang + '.json') : null
    }];
    langs.tags.forEach(function(tag) {
      data.builds.push({
        lang: tag,
        isDefault: false,
        sourceDirs: [data.sourceDir, langs.dirs[tag]],
        compiledPath: path.join(outDir, 'game_' + tag + '.json'),
        aliasPath: null
      });
    });
    return callback(null, data);
  };

  // A marker to tell the builds apart in messages.
  var label = function(data, build) {
    return (data.lang && build.lang) ? ' [' + build.lang + ']' : '';
  };

  var checkBuildUpToDate = function(data, build, callback) {
    build.needsCompilation = true;
    if (data.force) {
      return callback(null);
    }
    utils.isUpToDate(
      build.sourceDirs, build.compiledPath,
      function(err, utd) {
        if (err) {
          return callback(err);
        }
        build.needsCompilation = !utd;
        return callback(null);
      });
  };

  var warnAndCompileBuild = function(data, build, callback) {
    if (!build.needsCompilation) {
      if (data.command === 'compile') {
        console.log(
          ('Game' + label(data, build) +
           ' is up to date. Force compile with -f/--force.').red
          );
      }
      return callback(null);
    }
    if (data.command !== 'compile') {
      console.log(
        ('Game file' + label(data, build) +
         ' is out of date, recompiling.').red
        );
    }
    utils.fetchLayeredContent(build.sourceDirs, function(err, files, ignored) {
      if (err) {
        return callback(err);
      }
      ignored.forEach(function(name) {
        console.log(
          ('Warning' + label(data, build) + ': ignoring ' + name +
           ' (info.dry is only read from the source directory).').red
          );
      });
      compiler.compileGame(files, function(err, game) {
        if (err) {
          return callback(err);
        }
        if (build.lang) {
          game.language = build.lang;
        }
        build.game = game;
        return callback(null);
      });
    });
  };

  var saveBuild = function(data, build, callback) {
    if (!build.needsCompilation) {
      return callback(null);
    }
    var indent = data.indent ? 2 : 0;
    compiler.convertGameToJSON(build.game, indent, function(err, json) {
      /* istanbul ignore if */
      if (err) {
        return callback(err);
      }
      mkdirp(path.dirname(build.compiledPath), function(err) {
        /* istanbul ignore if */
        if (err) {
          return callback(err);
        }
        fs.writeFile(build.compiledPath, json, function(err) {
          /* istanbul ignore if */
          if (err) {
            return callback(err);
          }
          callback(null);
        });
      });
    });
  };

  // Writes the default language a second time under its tag.
  var writeAlias = function(data, build, callback) {
    if (!build.aliasPath) {
      return callback(null);
    }
    fs.readFile(build.compiledPath, function(err, json) {
      if (err) {
        return callback(err);
      }
      fs.writeFile(build.aliasPath, json, function(err) {
        callback(err || null);
      });
    });
  };

  var readJSON = function(filePath, callback) {
    fs.readFile(filePath, function(err, json) {
      if (err) {
        return callback(err);
      }
      var result;
      try {
        result = JSON.parse(json);
      } catch (parseErr) {
        return callback(parseErr);
      }
      return callback(null, result);
    });
  };

  // Warns when a translation no longer has the same structure as the
  // default language.
  var checkParity = function(data, build, callback) {
    if (build.isDefault || !build.needsCompilation) {
      return callback(null);
    }
    readJSON(data.builds[0].compiledPath, function(err, base) {
      if (err) {
        return callback(err);
      }
      readJSON(build.compiledPath, function(err, other) {
        if (err) {
          return callback(err);
        }
        parity.compare(base, other).forEach(function(problem) {
          console.log(('Warning' + label(data, build) + ': ' + problem).red);
        });
        return callback(null);
      });
    });
  };

  var runBuilds = function(data, callback) {
    async.eachSeries(data.builds, function(build, done) {
      async.series([
        function(next) {
          checkBuildUpToDate(data, build, next);
        },
        function(next) {
          warnAndCompileBuild(data, build, next);
        },
        function(next) {
          saveBuild(data, build, next);
        },
        function(next) {
          writeAlias(data, build, next);
        },
        function(next) {
          checkParity(data, build, next);
        }
      ], function(err) {
        done(err || null);
      });
    }, function(err) {
      if (err) {
        return callback(err);
      }
      // The other commands (run, make-html, ...) read these three fields.
      // They describe the default language.
      var main = data.builds[0];
      data.compiledPath = main.compiledPath;
      data.needsCompilation = main.needsCompilation;
      data.game = main.game;
      return callback(null, data);
    });
  };

  // ----------------------------------------------------------------------
  // Compile: Checks a project is correct and compiles.
  // ----------------------------------------------------------------------

  // Shared by the commands that can build translations.
  var langHelp = 'Also builds translations, which live in directories ' +
    'called source_<LANG> next to the source directory. Give a language ' +
    'tag (de-DE), a comma separated list (de-DE,fr-FR) or "all" for ' +
    'every source_* directory. Needs a "language" property in ' +
    'source/info.dry.';

  var cmdCompile = new utils.Command('compile');
  cmdCompile.createArgumentParser = function(subparsers) {
    var parser = subparsers.addParser(this.name, {
      help: 'Compile a project.',
      description: 'Compiles the source files for a project into the ' +
        'Javascript data structure used by the various platforms. ' +
        'This command isn\'t normally required. It is more common to make ' +
        'one of the outputs (e.g. dendry make-html <PROJECT>), which ' +
        'will automatically run the compiler if the compiled data is ' +
        'missing or out of date.'
    });
    parser.addHelp = false;
    parser.addArgument(['project'], {
      nargs: '?',
      help: 'The project to compile (default: the current directory).'
    });
    parser.addArgument(['-i', '--indent'], {
      action: 'storeTrue',
      defaultValue: false,
      help: 'Indents the generated data structure (for human readability).'
    });
    parser.addArgument(['-f', '--force'], {
      action: 'storeTrue',
      defaultValue: false,
      help: 'Always recompiles, even if the compiled game is up to date.'
    });
    parser.addArgument(['--lang'], {
      action: 'store',
      metavar: 'LANG',
      help: langHelp
    });
  };
  cmdCompile.run = function(args, callback) {
    var getData = function(callback) {
      callback(null, args);
    };
    async.waterfall([getData, ensureProject,
                     readDefaultLanguage,
                     planBuilds,
                     runBuilds],
                    callback);
  };

  module.exports = {
    cmd: cmdCompile,
    langHelp: langHelp
  };
}());
