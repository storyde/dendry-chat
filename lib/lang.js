/* dendry
 * http://github.com/idmillington/dendry
 *
 * MIT License
 */
/*jshint indent:2 */
(function() {
  'use strict';

  // A language tag as used in folder names and info.dry: a language,
  // optionally followed by a script and/or a region, e.g. de, de-DE,
  // zh-Hant-TW.
  var tagRe = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

  // Brings a language tag into its usual spelling: 'de-de' and 'DE_de'
  // both become 'de-DE'. Returns null if the value is not a language tag.
  var normalizeTag = function(value) {
    var tag = String(value === undefined || value === null ? '' : value);
    tag = tag.trim().replace(/_/g, '-');
    if (!tagRe.test(tag)) {
      return null;
    }
    return tag.split('-').map(function(part, i) {
      if (i === 0) {
        // Language: de
        return part.toLowerCase();
      }
      if (part.length === 2) {
        // Region: DE
        return part.toUpperCase();
      }
      if (part.length === 4) {
        // Script: Latn
        return part.charAt(0).toUpperCase() + part.substr(1).toLowerCase();
      }
      return part.toLowerCase();
    }).join('-');
  };

  module.exports = {
    normalizeTag: normalizeTag
  };
}());
