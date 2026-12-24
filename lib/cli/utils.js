/* dendry
 * http://github.com/idmillington/dendry
 *
 * MIT License
 */
/*jshint indent:2 */
(function() {
  'use strict';

  var path = require('path');
  var fs = require('fs');
  var dive = require('dive');
  var async = require('async');
  var handlebars = require('handlebars');
  var _ = require('lodash');

  var compiler = require('../parsers/compiler');
  var lang = require('../lang');

  // Makes sure a the given project directory exists and return its path.
  var getProjectPath = function(projectName, callback) {
    var projectDir = path.resolve(process.cwd(), projectName || '.');
    if (!fs.existsSync(projectDir)) {
      return callback(new Error('No such directory: ' + projectDir));
    }
    // Project directories have a 'source' subdirectory in which there is the
    // top level info.dry file.
    var infoPath = path.join(projectDir, 'source', 'info.dry');
    if (!fs.existsSync(infoPath)) {
      return callback(new Error(
        'No info file found in: ' + projectDir + '/source' +
        '(usually means this is not a project).'
        ));
    }
    callback(null, projectDir);
  };

  // Finds the path to the given template.
  var getTemplatePath = function(templateName, templateType, callback) {
    templateName = templateName || 'default';
    var sourceDir = templateName;
    if (!fs.existsSync(sourceDir)) {
      sourceDir = path.resolve(__dirname, '..', 'templates',
                               templateType, sourceDir);
      if (!fs.existsSync(sourceDir)) {
        return callback(new Error(
          'Can\'t find ' + templateType + ' template: ' + templateName
          ));
      }
    }
    return callback(null, sourceDir, templateName);
  };

  // Finds the latest modification time for a dry file in the given
  // directory, or its children.
  var getLatestMTime = function(diry, pattern, callback) {
    if (callback === undefined && _.isFunction(pattern)) {
      callback = pattern;
      pattern = undefined;
    }
    pattern = pattern || /\.dry$/;

    var latest = null;
    walkDir(diry, {}, function(srcpath, done) {
      // Skip non relevant files.
      if (!pattern.test(srcpath)) {
        return done();
      }
      fs.stat(srcpath, function(err, stat) {
        if (err) {
          return done(); // Ignore errors.
        }
        if (latest === null || stat.mtime > latest) {
          latest = stat.mtime;
        }
        done();
      });
    }, function(err) {
      if (err) {
        callback(err);
      } else {
        callback(null, latest);
      }
    });
  };

  // Checks if the given target (whatever it may be) is at least as recent
  // as the most recent dry file in the source directory. Several source
  // directories can be given as an array; the target then has to be at
  // least as recent as the most recent dry file in any of them.
  var isUpToDate = function(sourceDirs, targetPath, callback) {
    sourceDirs = [].concat(sourceDirs);
    if (fs.existsSync(targetPath)) {
      // Check its date.
      fs.stat(targetPath, function(err, stat) {
        if (err) {
          return callback(err);
        }
        async.map(sourceDirs, function(sourceDir, done) {
          getLatestMTime(sourceDir, done);
        }, function(err, times) {
          if (err) {
            return callback(err);
          }
          var upToDate = times.every(function(latest) {
            return stat.mtime >= latest;
          });
          return callback(null, upToDate);
        });
      });
    } else {
      return callback(null, false);
    }
  };

  // Transform and copy template
  var copyTemplate = function(sourceDir, destDir, data, callback) {
    var mkDir = function(sourcePath, done) {
      var pathFrag = path.relative(sourceDir, sourcePath);
      var destPath = path.join(destDir, pathFrag);
      try {
        fs.mkdirSync(destPath); // Sync because further paths may depend on it.
        if (pathFrag) {
          console.log(('    Directory: ' + pathFrag).grey);
        }
      } catch (err) {
        if (pathFrag) {
          console.log(('    Overwriting: ' + pathFrag).grey);
        }
      }
      done();
    };
    var copyFile = function(sourcePath, done) {
      var pathFrag = path.relative(sourceDir, sourcePath);
      var filename = path.basename(pathFrag);
      var destPath;
      var doCopyFile = function() {
        fs.readFile(sourcePath, function(err, input) {
          if (err) {
            return done(err);
          }
          var template = handlebars.compile(input.toString());
          var output = template(data);
          fs.writeFile(destPath, output, function(err) {
            if (err) {
              return done(err);
            }
            console.log(('    File: ' + pathFrag).grey);
            done();
          });
        });
      };
      if (filename.substr(0, 1) === '+') {
        pathFrag = path.join(path.dirname(pathFrag), filename.substr(1));
        destPath = path.join(destDir, pathFrag);
        if (data.overwrite) {
          doCopyFile();
        } else {
          // We have a file we shouldn't overwrite.
          fs.exists(destPath, function(exists) {
            if (exists) {
              // Nothing to do here.
              done();
            } else {
              // Do the copy.
              doCopyFile();
            }
          });
        }
      } else {
        // We should overwrite the destination in all cases.
        destPath = path.join(destDir, pathFrag);
        doCopyFile();
      }
    };
    var doCopy = function(err) {
      if (err) {
        return callback(err);
      }
      walkDir(
        sourceDir, {directories:true, files:false}, mkDir,
        function(err) {
          if (err) {
            return callback(err);
          }
          walkDir(sourceDir, {}, copyFile, function(err) {
            if (err) {
              return callback(err);
            } else {
              callback(null, data);
            }
          });
        });
    };

    // Add additional context information.
    data.year = (new Date()).getFullYear();
    mkDir(sourceDir, doCopy);
  };

  /* An augmented version of dive that allows the processing 'action'
   * function to be asynchronous. It should accept a parameter
   * 'finished' which should be called when it has completed its work,
   * with an error if something happened. Errors are not passed along
   * to future actions, but actions are stopped and the finish routine
   * is called. Unlike dive, the finished routine is guaranteed to be
   * called after all actions have completed, and is passed the error,
   * if there is one.
   *
   * action(src, done); done(err)
   * finished(err)
   */
  var walkDir = function(diry, opts, action, finished) {
    var hasFinishedDive = false;
    var donesPending = 0;
    var error;
    var completed = false;
    var complete = function() {
      if (!completed) {
        completed = true;
        if (error !== undefined) {
          return finished(error);
        } else {
          return finished();
        }
      }
    };
    dive(diry, opts, function(err, srcpath) {
      if (err) {
        error = err;
        /* istanbul ignore else */
        if (donesPending === 0) {
          complete();
        }
      } else if (!error) {
        donesPending++;
        action(srcpath, function(err) {
          if (err) {
            error = err;
          }
          donesPending--;
          // This may be untestable, because of the async nature of the walk.
          /* istanbul ignore next */
          if (donesPending === 0 && hasFinishedDive) {
            complete();
          }
        });
      }
    }, function() {
      // Only called when no error is passed to the dive action callback.
      hasFinishedDive = true;
      // This may be untestable, because of the async nature of the walk.
      /* istanbul ignore next */
      if (donesPending === 0) {
        complete();
      }
    });
  };

  var fetchContent = function(diry, callback) {
    var files = [];
    walkDir(diry, {}, function(sourcePath, done) {
      fs.readFile(sourcePath, function(err, content) {
        if (err) {
          return done(err);
        }
        
        files.push({
          name: sourcePath,
          contents: content.toString()
        });
        done();
      });
    },function(err) {
      /* istanbul ignore if */
      if (err) {
        return callback(err);
      } else {
        callback(null, files);
      }
    });
  };

  // ----------------------------------------------------------------------
  // Languages
  //
  // A project keeps its default language in the 'source' directory.
  // Translations live next to it in directories called 'source_<tag>',
  // where <tag> is a language tag such as de-DE.

  var langDirRe = /^source_(.+)$/;

  // Finds the translation directories of a project.
  // Returns {tag: absolutePath}.
  var findLanguageDirs = function(projectDir) {
    var result = {};
    fs.readdirSync(projectDir).forEach(function(name) {
      var match = langDirRe.exec(name);
      var tag = match && lang.normalizeTag(match[1]);
      var diry = path.join(projectDir, name);
      if (tag && fs.statSync(diry).isDirectory()) {
        result[tag] = diry;
      }
    });
    return result;
  };

  // Turns one requested language ('de-DE', but also 'de' or 'DE') into
  // one of the known tags. Throws if nothing, or more than one tag, fits.
  var matchLangRequest = function(request, knownTags) {
    var wanted = request.toLowerCase().replace(/_/g, '-');
    var exact = knownTags.filter(function(tag) {
      return tag.toLowerCase() === wanted;
    });
    if (exact.length === 1) {
      return exact[0];
    }
    var partial = knownTags.filter(function(tag) {
      return tag.toLowerCase().split('-').indexOf(wanted) !== -1;
    });
    if (partial.length === 1) {
      return partial[0];
    }
    if (partial.length > 1) {
      throw new Error(
        'Language "' + request + '" is ambiguous, it matches: ' +
        partial.join(', ') + '.'
        );
    }
    throw new Error(
      'No language "' + request + '" in this project. Available: ' +
      (knownTags.join(', ') || 'none') + '.'
      );
  };

  // Works out which translations to build.
  //   langArg: undefined, 'all', one tag ('de-DE') or a comma separated
  //     list of tags ('de-DE,fr-FR').
  //   defaultLang: the language of the 'source' directory, if known.
  // Returns {dirs: {tag: absolutePath}, tags: [tags to build in addition
  // to the default language]}. Throws on a request that can't be met.
  var resolveLanguages = function(projectDir, langArg, defaultLang) {
    var dirs = findLanguageDirs(projectDir);
    if (defaultLang && dirs[defaultLang]) {
      throw new Error(
        'The directory source_' + defaultLang + ' clashes with "language: ' +
        defaultLang + '" in source/info.dry. The default language lives ' +
        'in the source directory.'
        );
    }
    var result = {dirs: dirs, tags: []};
    if (!langArg) {
      return result;
    }
    if (!defaultLang) {
      throw new Error(
        'Building translations needs to know the language of the source ' +
        'directory. Add a line like "language: en-US" to source/info.dry.'
        );
    }
    var known = Object.keys(dirs).sort();
    var requested;
    if (langArg.trim().toLowerCase() === 'all') {
      requested = known;
    } else {
      requested = langArg.split(',').map(function(item) {
        return item.trim();
      }).filter(function(item) {
        return item.length > 0;
      }).map(function(item) {
        return matchLangRequest(item, known.concat([defaultLang]));
      });
    }
    result.tags = _.uniq(requested).filter(function(tag) {
      return tag !== defaultLang;
    });
    return result;
  };

  // Reads several source directories as layers: the first one is the
  // base, and a file in a later directory replaces the file with the
  // same relative path in the earlier ones. The exception is the
  // top-level info.dry, which is only ever taken from the base.
  //
  // Calls back with the list of files (in the same format as
  // fetchContent, sorted by relative path) and the paths of the info.dry
  // files that were ignored.
  var fetchLayeredContent = function(dirs, callback) {
    var byRelPath = {};
    var ignored = [];
    async.eachSeries(dirs, function(diry, done) {
      var isOverlay = diry !== dirs[0];
      fetchContent(diry, function(err, files) {
        if (err) {
          return done(err);
        }
        files.forEach(function(file) {
          var rel = path.relative(diry, file.name).split(path.sep).join('/');
          if (isOverlay && rel === 'info.dry') {
            ignored.push(file.name);
          } else {
            byRelPath[rel] = file;
          }
        });
        done();
      });
    }, function(err) {
      if (err) {
        return callback(err);
      }
      var files = Object.keys(byRelPath).sort().map(function(rel) {
        return byRelPath[rel];
      });
      callback(null, files, ignored);
    });
  };

  var loadCompiledGame = function(inPath, callback) {
    fs.readFile(inPath, function(err, json) {
      /* istanbul ignore if */
      if (err) {
        return callback(err);
      }
      compiler.convertJSONToGame(json, function(err, game) {
        /* istanbul ignore if */
        if (err) {
          return callback(err);
        } else {
          return callback(null, game, json);
        }
      });
    });
  };


  // ----------------------------------------------------------------------

  /* Instantiate this prototype to create a new top level management
   * command. Instantiation automatically registers the command. */
  var Command = function(name) {
    this.name = name;
    Command.commandList.push(this);
    Command.commandMap[name] = this;
  };
  Command.prototype.createArgumentParser = function(subparsers) {
    throw new Error('Command "' + this.name + '" must define a subparser.');
  };
  Command.prototype.run = function(args) {
    throw new Error('Command "' + this.name + '" has no implementation.');
  };
  Command.commandList = [];
  Command.commandMap = {};

  // ----------------------------------------------------------------------

  module.exports = {
    getProjectPath: getProjectPath,
    getTemplatePath: getTemplatePath,
    getLatestMTime: getLatestMTime,
    isUpToDate: isUpToDate,
    copyTemplate: copyTemplate,
    loadCompiledGame: loadCompiledGame,
    walkDir: walkDir,
    fetchContent: fetchContent,

    findLanguageDirs: findLanguageDirs,
    resolveLanguages: resolveLanguages,
    fetchLayeredContent: fetchLayeredContent,

    Command: Command
  };

}());
