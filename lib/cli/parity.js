/* dendry
 * http://github.com/idmillington/dendry
 *
 * MIT License
 */
/*jshint indent:2 */
(function() {
  'use strict';

  var _ = require('lodash');

  // Compares a translation of a game with the default language and
  // reports where the two no longer have the same structure. Both games
  // are given as plain data, as read from a compiled game file (so logic
  // appears as {$code: 'source'}).
  //
  // A translation may change texts. It may not change ids, tags or
  // logic, because then the two languages are different games.

  // Properties a translator is expected to change.
  var TEXT_KEYS = {
    title: true, subtitle: true, unavailableSubtitle: true, content: true
  };

  var stringRe = /"((?:[^"\\]|\\.)*)"/g;
  var comparedRe = /[=!]=\s*"((?:[^"\\]|\\.)*)"/g;

  // Finds all text values the game compares against somewhere, for
  // example "org" in: Q['player'] == "org". These work like ids.
  var collectCompared = function(game) {
    var found = {};
    JSON.stringify(game, function(key, value) {
      if (key === '$code' && typeof value === 'string') {
        var match;
        comparedRe.lastIndex = 0;
        while ((match = comparedRe.exec(value)) !== null) {
          found[match[1]] = true;
        }
      }
      return value;
    });
    return found;
  };

  // Makes a copy of the value without anything translatable. In logic,
  // text that is only stored (name = "Friends and neighbours") is
  // blanked out; text that is compared against is kept.
  var skeleton = function(value, compared) {
    if (_.isArray(value)) {
      return value.map(function(item) {
        return skeleton(item, compared);
      });
    }
    if (_.isObject(value)) {
      var result = {};
      Object.keys(value).forEach(function(key) {
        if (TEXT_KEYS[key]) {
          return;
        }
        if (key === '$code' && typeof value[key] === 'string') {
          result[key] = value[key].replace(stringRe, function(all, inner) {
            return compared[inner] ? all : '"*"';
          });
          return;
        }
        result[key] = skeleton(value[key], compared);
      });
      return result;
    }
    return value;
  };

  // Returns a list of human readable problems (empty if there are none).
  var compare = function(base, other) {
    var problems = [];
    var compared = collectCompared(base);

    ['scenes', 'qualities', 'qdisplays'].forEach(function(kind) {
      var baseIds = Object.keys(base[kind] || {});
      var otherIds = Object.keys(other[kind] || {});
      _.difference(baseIds, otherIds).forEach(function(id) {
        problems.push(kind + ' "' + id + '" is missing.');
      });
      _.difference(otherIds, baseIds).forEach(function(id) {
        problems.push(
          kind + ' "' + id + '" does not exist in the default language.'
          );
      });
    });

    _.each(base.scenes, function(scene, id) {
      var twin = (other.scenes || {})[id];
      if (!twin) {
        return;
      }
      var a = skeleton(scene, compared);
      var b = skeleton(twin, compared);
      _.union(Object.keys(a), Object.keys(b)).forEach(function(key) {
        if (!_.isEqual(a[key], b[key])) {
          problems.push(
            'scene "' + id + '": property "' + key +
            '" differs from the default language.'
            );
        }
      });
    });

    return problems;
  };

  module.exports = {
    compare: compare
  };
}());
