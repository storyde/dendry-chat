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
  var async = require('async');
  var browserify = require('browserify');
  var uglify = require('uglify-js');

  var utils = require('../utils');
  var compile = require('./compile');
  var cmdCompile = compile.cmd;

  // Loads the compiled game of every language that is being built.
  var loadGameAndSource = function(data, callback) {
    async.eachSeries(data.builds, function(build, done) {
      utils.loadCompiledGame(build.compiledPath, function(err, game, json) {
        if (err) {
          return done(err);
        }
        build.gameFile = json;
        build.game = game;
        done(null);
      });
    }, function(err) {
      if (err) {
        return callback(err);
      }
      // The template is filled in with the default language.
      data.gameFile = data.builds[0].gameFile;
      data.game = data.builds[0].game;
      callback(null, data);
    });
  };

  var browserifyUI = function(data, callback) {
    var b = browserify();
    b.add(path.resolve(__dirname, '../../ui/browser.js'));
    b.bundle(function(err, buffer) {
      if (err) {
        return callback(err);
      }
      var str = buffer.toString();
      data.browserify = str;
      return callback(null, data);
    });
  };

  // Builds the code of one bundle per language: the game data of that
  // language, followed by the engine and browser interface. The engine is
  // the same for every language, so it is only compressed once (the game
  // data is a single string, which compression would not change).
  var uglifyBundle = function(data, callback) {
    var engineCode = data.browserify;
    if (!data.pretty) {
      // Updated for uglify-js@3 API
      var result = uglify.minify(engineCode, {
        compress: {}
      });
      if (result.error) {
        return callback(result.error);
      }
      engineCode = result.code;
    }

    data.builds.forEach(function(build) {
      var wrapped = {compiled: build.gameFile.toString()};
      if (build.lang) {
        wrapped.lang = build.lang;
      }
      build.code = 'window.game=' + JSON.stringify(wrapped) + ';' + engineCode;
    });

    // The template's core.js is always the default language.
    data.code = data.builds[0].code;

    // The list of languages of this build, for the page to choose from.
    var available = data.builds.map(function(build) {
      return build.lang;
    }).filter(function(tag) {
      return !!tag;
    });
    data.languagesJSON = JSON.stringify({
      default: data.defaultLang || null,
      available: available
    });
    return callback(null, data);
  };

  var getTemplateDir = function(data, callback) {
    utils.getTemplatePath(
      data.template, 'html',
      function(err, templateDir, name) {
        if (err) {
          return callback(err);
        }
        data.templateDir = templateDir;
        data.template = name;
        return callback(null, data);
      });
  };

  var getDestDir = function(data, callback) {
    data.destDir = path.join(data.projectDir, 'out', 'html');
    callback(null, data);
  };

  var notifyUser = function(data, callback) {
    console.log(('Creating HTML build in: ' + data.destDir).grey);
    console.log(('Using template: ' + data.template).grey);
    callback(null, data);
  };

  var createHTML = function(data, callback) {
    fs.exists(data.destDir, function(exists) {
      if (exists) {
        if (data.overwrite) {
          console.log(
            'Warning: Overwriting existing HTML and custom content.'.red
          );
        } else {
          console.log(
            'Warning: Overwriting existing HTML content.'.red
          );
        }
      }
      utils.copyTemplate(
        data.templateDir, data.destDir, data,
        function(err) {
          if (err) {
            return callback(err);
          } else {
            return callback(null, data);
          }
        });
    });
  };

  // Writes one bundle per language next to the template's core.js:
  // core.<tag>.js. Every language listed in languages.js gets one, so
  // the page can load any listed language by name. A project that does
  // not declare its language only gets core.js.
  var writeLanguageBundles = function(data, callback) {
    var builds = data.builds.filter(function(build) {
      return !!build.lang;
    });
    async.eachSeries(builds, function(build, done) {
      var name = 'core.' + build.lang + '.js';
      fs.writeFile(path.join(data.destDir, name), build.code, function(err) {
        if (err) {
          return done(err);
        }
        console.log(('    File: ' + name).grey);
        done(null);
      });
    }, function(err) {
      if (err) {
        return callback(err);
      }
      return callback(null, data);
    });
  };

  // ----------------------------------------------------------------------
  // Make-HTML: Creates a playable HTML version of the game.
  // ----------------------------------------------------------------------

  var cmdMakeHTML = new utils.Command('make-html');
  cmdMakeHTML.createArgumentParser = function(subparsers) {
    var parser = subparsers.addParser(this.name, {
      help: 'Make a project into a playable HTML page.',
      description: 'Builds a HTML version of a game, compiling it first ' +
        'if it is out of date. The compilation uses a template which ' +
        'can be a predefined template, or the path to a directory. ' +
        'Templates use the handlebars templating system. The default ' +
        'HTML template (called "default") compresses the browser interface ' +
        'and your game content and embeds it in a single HTML file, for the ' +
        'most portable game possible.'
    });
    parser.addArgument(['project'], {
      nargs: '?',
      help: 'The project to compile (default: the current directory).'
    });
    parser.addArgument(['-t', '--template'], {
      help: 'A theme template to use (default: the "default" theme). ' +
        'Can be the name of a built-in theme, or the path to a theme.'
    });
    parser.addArgument(['--pretty'], {
      action: 'storeTrue',
      defaultValue: false,
      help: 'Doesn\'t run the output through uglify for compression.'
    });
    parser.addArgument(['--overwrite'], {
      action: 'storeTrue',
      defaultValue: false,
      help: 'Overwrites all files, including those designed for customization.'
    });
    parser.addArgument(['-f', '--force'], {
      action: 'storeTrue',
      defaultValue: false,
      help: 'Always recompiles, even if the compiled game is up to date.'
    });
    parser.addArgument(['--lang'], {
      action: 'store',
      metavar: 'LANG',
      help: compile.langHelp + ' Each language is written to ' +
        'core.<LANG>.js; core.js is always the default language.'
    });
  };
  cmdMakeHTML.run = function(args, callback) {
    var getData = function(callback) {
      cmdCompile.run(args, callback);
    };

    async.waterfall([getData, loadGameAndSource,
                     browserifyUI, uglifyBundle,
                     getTemplateDir, getDestDir,
                     notifyUser, createHTML,
                     writeLanguageBundles], callback);
  };

  module.exports = {
    cmd: cmdMakeHTML
  };
}());
