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
  var os = require('os');
  var should = require('should');
  // Disable errors from using the should library.
  /*jshint -W030 */

  var lang = require('../lib/lang');
  var utils = require('../lib/cli/utils');
  var parity = require('../lib/cli/parity');
  var compiler = require('../lib/parsers/compiler');

  var noerr = function(err) {
    if (err) {
      console.trace(err);
    }
    (!!err).should.be.false;
  };

  var projectDir = path.resolve(__dirname, 'files', 'test_game');
  var sourceDir = path.join(projectDir, 'source');
  var germanDir = path.join(projectDir, 'source_de-DE');

  // Makes an empty project directory with the given sub-directories.
  var makeProject = function(dirNames) {
    var diry = fs.mkdtempSync(path.join(os.tmpdir(), 'dendry-lang-'));
    dirNames.forEach(function(name) {
      fs.mkdirSync(path.join(diry, name));
    });
    return diry;
  };

  var removeProject = function(diry) {
    fs.readdirSync(diry).forEach(function(name) {
      var sub = path.join(diry, name);
      fs.readdirSync(sub).forEach(function(file) {
        fs.unlinkSync(path.join(sub, file));
      });
      fs.rmdirSync(sub);
    });
    fs.rmdirSync(diry);
  };

  describe('languages', function() {

    // ----------------------------------------------------------------------

    describe('language tags', function() {
      it('should leave a well formed tag alone', function() {
        lang.normalizeTag('de-DE').should.equal('de-DE');
        lang.normalizeTag('en').should.equal('en');
      });

      it('should fix the case of a tag', function() {
        lang.normalizeTag('DE-de').should.equal('de-DE');
        lang.normalizeTag('zh-hant-tw').should.equal('zh-Hant-TW');
        lang.normalizeTag('es-419').should.equal('es-419');
      });

      it('should accept underscores and surrounding space', function() {
        lang.normalizeTag(' pt_br ').should.equal('pt-BR');
      });

      it('should reject things that are not tags', function() {
        (lang.normalizeTag('german!') === null).should.be.true;
        (lang.normalizeTag('d') === null).should.be.true;
        (lang.normalizeTag('') === null).should.be.true;
        (lang.normalizeTag(undefined) === null).should.be.true;
      });
    });

    // ----------------------------------------------------------------------

    describe('finding translations', function() {
      it('should find the translation directories', function() {
        var dirs = utils.findLanguageDirs(projectDir);
        Object.keys(dirs).should.eql(['de-DE']);
        dirs['de-DE'].should.equal(germanDir);
      });

      it('should build no translations by default', function() {
        var result = utils.resolveLanguages(projectDir, undefined, 'en-US');
        result.tags.should.eql([]);
      });

      it('should not need a default language without a request', function() {
        var result = utils.resolveLanguages(projectDir, undefined, null);
        result.tags.should.eql([]);
      });

      it('should build every translation for "all"', function() {
        var result = utils.resolveLanguages(projectDir, 'all', 'en-US');
        result.tags.should.eql(['de-DE']);
        result.dirs['de-DE'].should.equal(germanDir);
      });

      it('should accept a tag in any case', function() {
        utils.resolveLanguages(projectDir, 'de-de', 'en-US')
          .tags.should.eql(['de-DE']);
      });

      it('should accept a part of a tag if it is unique', function() {
        utils.resolveLanguages(projectDir, 'de', 'en-US')
          .tags.should.eql(['de-DE']);
        utils.resolveLanguages(projectDir, 'DE', 'en-US')
          .tags.should.eql(['de-DE']);
      });

      it('should accept a list and drop the default language', function() {
        utils.resolveLanguages(projectDir, 'de-DE, en-US,de', 'en-US')
          .tags.should.eql(['de-DE']);
      });

      it('should reject an unknown language', function() {
        (function() {
          utils.resolveLanguages(projectDir, 'fr', 'en-US');
        }).should.throw(
          'No language "fr" in this project. Available: de-DE, en-US.'
        );
      });

      it('should require a default language for a request', function() {
        (function() {
          utils.resolveLanguages(projectDir, 'all', null);
        }).should.throw(/Add a line like "language: en-US"/);
      });

      it('should reject an ambiguous language', function() {
        var diry = makeProject(['source', 'source_de-DE', 'source_de-AT']);
        try {
          (function() {
            utils.resolveLanguages(diry, 'de', 'en-US');
          }).should.throw(
            'Language "de" is ambiguous, it matches: de-AT, de-DE.'
          );
          utils.resolveLanguages(diry, 'at', 'en-US')
            .tags.should.eql(['de-AT']);
          utils.resolveLanguages(diry, 'all', 'en-US')
            .tags.should.eql(['de-AT', 'de-DE']);
        } finally {
          removeProject(diry);
        }
      });

      it('should reject a directory for the default language', function() {
        var diry = makeProject(['source', 'source_en-us']);
        try {
          (function() {
            utils.resolveLanguages(diry, undefined, 'en-US');
          }).should.throw(/source_en-US clashes with "language: en-US"/);
        } finally {
          removeProject(diry);
        }
      });

      it('should ignore directories that are not translations', function() {
        var diry = makeProject(['source', 'source_old!', 'sources', 'out']);
        try {
          utils.findLanguageDirs(diry).should.eql({});
        } finally {
          removeProject(diry);
        }
      });
    });

    // ----------------------------------------------------------------------

    describe('layered content', function() {
      var findFile = function(files, ending) {
        var result = files.filter(function(file) {
          return file.name.split(path.sep).join('/').slice(-ending.length) ===
            ending;
        });
        result.length.should.equal(1);
        return result[0];
      };

      it('should read one directory like fetchContent', function(done) {
        utils.fetchContent(sourceDir, function(err, plain) {
          noerr(err);
          utils.fetchLayeredContent([sourceDir], function(err, files, ignored) {
            noerr(err);
            ignored.should.eql([]);
            files.length.should.equal(plain.length);
            done();
          });
        });
      });

      it('should let a translated file replace the original', function(done) {
        utils.fetchContent(sourceDir, function(err, plain) {
          noerr(err);
          utils.fetchLayeredContent(
            [sourceDir, germanDir],
            function(err, files) {
              noerr(err);
              // Nothing is added: the translation only replaces.
              files.length.should.equal(plain.length);
              var alpha = findFile(files, 'scenes/alpha.scene.dry');
              alpha.name.should.equal(
                path.join(germanDir, 'scenes', 'alpha.scene.dry')
              );
              alpha.contents.should.containEql('Das ist die Alpha-Szene.');
              done();
            });
        });
      });

      it('should fall back to the original for other files', function(done) {
        utils.fetchLayeredContent([sourceDir, germanDir], function(err, files) {
          noerr(err);
          var beta = findFile(files, 'scenes/beta.scene.dry');
          beta.name.should.equal(
            path.join(sourceDir, 'scenes', 'beta.scene.dry')
          );
          done();
        });
      });

      it('should only take info.dry from the base', function(done) {
        utils.fetchLayeredContent(
          [sourceDir, germanDir],
          function(err, files, ignored) {
            noerr(err);
            ignored.should.eql([path.join(germanDir, 'info.dry')]);
            var info = findFile(files, '/info.dry');
            info.name.should.equal(path.join(sourceDir, 'info.dry'));
            done();
          });
      });

      it('should compile a translated game', function(done) {
        utils.fetchLayeredContent([sourceDir, germanDir], function(err, files) {
          noerr(err);
          compiler.compileGame(files, function(err, game) {
            noerr(err);
            game.title.should.equal('Test Game');
            game.scenes.alpha.title.should.equal('Alpha-Szene');
            game.scenes.beta.title.should.equal('Beta Scene');
            done();
          });
        });
      });

      it('should pass on errors', function(done) {
        var missing = path.join(projectDir, 'no-such-directory');
        utils.fetchLayeredContent([sourceDir, missing], function(err) {
          (!!err).should.be.true;
          done();
        });
      });
    });

    // ----------------------------------------------------------------------

    describe('up to date check', function() {
      var germanFile = path.join(germanDir, 'scenes', 'alpha.scene.dry');

      it('should treat a missing target as out of date', function(done) {
        var target = path.join(projectDir, 'no-such-file.json');
        utils.isUpToDate([sourceDir, germanDir], target, function(err, utd) {
          noerr(err);
          utd.should.be.false;
          done();
        });
      });

      it('should check every directory in a list', function(done) {
        // A target written now is newer than all the source files.
        var diry = makeProject(['out']);
        var target = path.join(diry, 'out', 'game.json');
        fs.writeFileSync(target, '{}');
        var original = fs.statSync(germanFile);
        var future = new Date(Date.now() + 60 * 60 * 1000);
        var cleanUp = function() {
          fs.utimesSync(germanFile, original.atime, original.mtime);
          removeProject(diry);
        };

        utils.isUpToDate([sourceDir, germanDir], target, function(err, utd) {
          if (err || !utd) {
            cleanUp();
          }
          noerr(err);
          utd.should.be.true;

          // Now change one file of the translation.
          fs.utimesSync(germanFile, future, future);
          utils.isUpToDate(sourceDir, target, function(err, utdSource) {
            utils.isUpToDate(
              [sourceDir, germanDir], target,
              function(err2, utdBoth) {
                cleanUp();
                noerr(err);
                noerr(err2);
                utdSource.should.be.true;
                utdBoth.should.be.false;
                done();
              });
          });
        });
      });
    });

    // ----------------------------------------------------------------------

    describe('structure check', function() {
      var makeGame = function() {
        return {
          title: 'Test',
          scenes: {
            root: {
              id: 'root',
              title: 'Start',
              tags: ['top'],
              maxVisits: 1,
              content: [{type: 'paragraph', content: 'Hello.'}],
              options: [{id: '@one', title: 'Go on'}],
              onArrival: [{$code: 'Q[\'who\'] = "Friends and neighbours";'}],
              viewIf: {$code: 'return (Q[\'player\'] == "org");'}
            },
            one: {
              id: 'one',
              title: 'One',
              onArrival: [{$code: 'Q[\'player\'] = "org";'}],
              content: 'One.'
            }
          },
          qualities: {foo: {id: 'foo'}},
          qdisplays: {}
        };
      };

      it('should accept an identical game', function() {
        parity.compare(makeGame(), makeGame()).should.eql([]);
      });

      it('should accept translated texts', function() {
        var other = makeGame();
        other.scenes.root.title = 'Anfang';
        other.scenes.root.content[0].content = 'Hallo.';
        other.scenes.root.options[0].title = 'Weiter';
        other.scenes.one.content = 'Eins.';
        parity.compare(makeGame(), other).should.eql([]);
      });

      it('should accept a translated text that is only stored', function() {
        var other = makeGame();
        other.scenes.root.onArrival[0].$code =
          'Q[\'who\'] = "Freunde und Nachbarn";';
        parity.compare(makeGame(), other).should.eql([]);
      });

      it('should report a translated text that is compared', function() {
        var other = makeGame();
        other.scenes.one.onArrival[0].$code = 'Q[\'player\'] = "Firma";';
        parity.compare(makeGame(), other).should.eql([
          'scene "one": property "onArrival" differs from the default ' +
          'language.'
        ]);
      });

      it('should report changed logic', function() {
        var other = makeGame();
        other.scenes.root.viewIf.$code = 'return (Q[\'player\'] == "one");';
        other.scenes.root.maxVisits = 2;
        parity.compare(makeGame(), other).should.eql([
          'scene "root": property "maxVisits" differs from the default ' +
          'language.',
          'scene "root": property "viewIf" differs from the default language.'
        ]);
      });

      it('should report a changed option target', function() {
        var other = makeGame();
        other.scenes.root.options[0].id = '@two';
        parity.compare(makeGame(), other).should.eql([
          'scene "root": property "options" differs from the default ' +
          'language.'
        ]);
      });

      it('should report missing and extra items', function() {
        var other = makeGame();
        delete other.scenes.one;
        other.scenes.eins = {id: 'eins'};
        delete other.qualities.foo;
        parity.compare(makeGame(), other).should.eql([
          'scenes "one" is missing.',
          'scenes "eins" does not exist in the default language.',
          'qualities "foo" is missing.'
        ]);
      });

      it('should accept the translated test game', function(done) {
        var toPlain = function(dirs, callback) {
          utils.fetchLayeredContent(dirs, function(err, files) {
            noerr(err);
            compiler.compileGame(files, function(err, game) {
              noerr(err);
              compiler.convertGameToJSON(game, 0, function(err, json) {
                noerr(err);
                callback(JSON.parse(json));
              });
            });
          });
        };
        toPlain([sourceDir], function(base) {
          toPlain([sourceDir, germanDir], function(other) {
            parity.compare(base, other).should.eql([]);
            done();
          });
        });
      });
    });

  });
}());
