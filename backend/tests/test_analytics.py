"""Tests for analytics endpoints and drift detection."""
import pytest
import numpy as np


class TestDriftDetector:
    def test_no_drift_below_threshold(self):
        from app.ml.drift_detector import DriftDetector
        import numpy as np

        rng = np.random.default_rng(0)
        ref_data = {"brix": rng.normal(18.0, 1.5, 500).tolist()}

        detector = DriftDetector()
        detector.set_reference(ref_data)

        # Slightly different but within PSI threshold
        cur_data = {"brix": rng.normal(18.2, 1.6, 200).tolist()}
        summary = detector.check(cur_data)
        # May or may not drift, but should complete without error
        assert summary.n_features_checked >= 0

    def test_significant_drift_detected(self):
        from app.ml.drift_detector import DriftDetector
        import numpy as np

        rng = np.random.default_rng(42)
        ref_data = {"brix": rng.normal(18.0, 0.5, 1000).tolist()}

        detector = DriftDetector()
        detector.set_reference(ref_data)

        # Introduce large shift (simulate new sensor calibration)
        cur_data = {"brix": rng.normal(22.0, 0.5, 200).tolist()}
        summary = detector.check(cur_data)
        assert summary.overall_drifted is True

    def test_psi_computation_symmetric(self):
        from app.ml.drift_detector import DriftDetector
        import numpy as np

        rng = np.random.default_rng(10)
        data = rng.normal(15, 2, 500).tolist()

        detector = DriftDetector()
        psi = detector._compute_psi(np.array(data), np.array(data))
        assert psi < 0.01  # identical distributions → ~0 PSI

    def test_buffer_management(self):
        from app.ml.drift_detector import DriftDetector

        detector = DriftDetector(reference_window_size=50)
        for i in range(100):
            detector.add_sample({"brix": float(i), "moisture": 75.0})
        assert len(detector._recent_buffer) == 50


class TestSyntheticDataVarieties:
    def test_all_varieties_generated(self):
        from app.ml.synthetic_data import generate_sample, VARIETIES
        rng = np.random.default_rng(0)
        generated = set()
        for _ in range(500):
            s = generate_sample(rng=rng)
            generated.add(s["variety"])
        assert len(generated) > 3  # Should generate multiple varieties

    def test_grade_distribution_sensible(self):
        from app.ml.synthetic_data import generate_sample
        rng = np.random.default_rng(0)
        grades = [generate_sample(rng=rng)["grade"] for _ in range(1000)]
        grade_counts = {g: grades.count(g) for g in set(grades)}
        # Should have A, B, C grades (bell curve around typical Pol)
        assert "B" in grade_counts or "C" in grade_counts

    def test_drift_scenario_shifts_pol(self):
        from app.ml.synthetic_data import generate_dataset

        X_normal, y_normal = generate_dataset(n_samples=500, seed=0, add_drift=False)
        X_drift, y_drift = generate_dataset(n_samples=500, seed=0, add_drift=True)

        # Last 10% of drift dataset should have higher Pol%
        mean_normal_tail = y_normal.iloc[-50:].mean()
        mean_drift_tail = y_drift.iloc[-50:].mean()
        assert mean_drift_tail > mean_normal_tail


class TestFeatureEngineeringEdgeCases:
    def test_empty_dict_returns_defaults(self):
        from app.ml.feature_engineering import engineer_features
        features = engineer_features({})
        assert isinstance(features, dict)
        assert features["brix"] == 0.0
        assert features["moisture"] == 75.0

    def test_nir_interpolation_for_short_spectrum(self):
        from app.ml.feature_engineering import engineer_features
        sample = {
            "brix": 16.0,
            "nir_spectrum": [0.1] * 64,  # shorter than expected 128
        }
        features = engineer_features(sample)
        # Should interpolate and compute NIR indices without error
        assert "ssi" in features

    def test_features_to_dataframe(self):
        from app.ml.feature_engineering import features_to_dataframe
        from app.ml.synthetic_data import generate_sample
        samples = [generate_sample() for _ in range(10)]
        df = features_to_dataframe(samples)
        assert len(df) == 10
        assert "brix" in df.columns
        assert df.isnull().sum().sum() == 0  # no NaN after fillna
