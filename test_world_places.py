"""Guard the admission rules for the supplementary GeoNames layer."""
import unittest

from index_world_places import add_features, feature_key


class FeatureNamesTest(unittest.TestCase):
    def test_compound_names(self):
        self.assertEqual(feature_key("خَوْر اَلْعُدَيْد"), "خور العديد")
        self.assertEqual(feature_key("Río Zaña"), "rio zana")
        for label in ("Odaid", "العديد", "Bay 109", "A B", ""):
            self.assertFalse(feature_key(label))

    def test_remove_ambiguous_aliases_from_both_lookup_and_output(self):
        # Existing city, ambiguous place and new homonyms must all survive
        # as exclusions even when a third record shares a candidate key.
        owners = {"old town": 5, "twin peaks": None}
        shared = {
            "old town": ("en", "Old Town"),
            "twin peaks": ("", "Twin Peaks"),
            "south shore": ("", "South Shore"),
        }
        features = {
            1: ("XX", "MT", {**shared, "mount red": ("", "Mount Red"),
                              "mont rouge": ("fr", "Mont Rouge")}),
            2: ("XX", "MT", {**shared, "blue peak": ("en", "Blue Peak")}),
            3: ("YY", "MT", {**shared, "white peak": ("en", "White Peak")}),
            4: ("YY", "MT", {"upper hill": ("", "Upper Hill"),
                              "upper mountain": ("", "Upper Mountain")}),
        }
        for order in (features, dict(reversed(list(features.items())))):
            rows, lookup = {}, owners.copy()
            add_features(rows, lookup, order)
            self.assertEqual(lookup, {**owners, "mount red": 1, "mont rouge": 1})
            self.assertEqual(rows, {1: ["XX", {"fr": "Mont Rouge"}, [], ["Mount Red"], "MT"]})
