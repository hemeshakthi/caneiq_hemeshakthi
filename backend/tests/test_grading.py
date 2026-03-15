"""Tests for grading ML pipeline and service."""
import pytest
import numpy as np


# ── ML Unit Tests ─────────────────────────────────────────────────────────────
class TestSyntheticData:
    def test_generate_sample_returns_expected_keys(self):
        from app.ml.synthetic_data import generate_sample
        sample = generate_sample()
        required_keys = {"variety", "brix", "pol_percentage", "moisture",
                         "fiber_percentage", "weight_tonnes", "temperature",
                         "nir_spectrum", "grade"}
        assert required_keys.issubset(sample.keys())

    def test_pol_within_realistic_range(self):
        from app.ml.synthetic_data import generate_sample
        rng = np.random.default_rng(0)
        for _ in range(200):
            s = generate_sample(rng=rng)
            assert 8.0 <= s["pol_percentage"] <= 22.0

    def test_grade_matches_pol(self):
        from app.ml.synthetic_data import pol_to_grade
        assert pol_to_grade(17.5) == "A"
        assert pol_to_grade(16.0) == "B"
        assert pol_to_grade(14.0) == "C"
        assert pol_to_grade(12.0) == "D"
        assert pol_to_grade(8.0) == "R"

    def test_nir_spectrum_length(self):
        from app.ml.synthetic_data import generate_sample
        sample = generate_sample()
        assert len(sample["nir_spectrum"]) == 128

    def test_generate_dataset_shapes(self):
        from app.ml.synthetic_data import generate_dataset
        X, y = generate_dataset(n_samples=200, seed=99)
        assert len(X) == 200
        assert len(y) == 200
        assert "brix" in X.columns


class TestFeatureEngineering:
    def test_engineer_features_output_type(self):
        from app.ml.feature_engineering import engineer_features
        from app.ml.synthetic_data import generate_sample
        sample = generate_sample()
        features = engineer_features(sample)
        assert isinstance(features, dict)
        assert len(features) > 10

    def test_derived_features_computed(self):
        from app.ml.feature_engineering import engineer_features
        sample = {
            "brix": 18.0,
            "moisture": 72.0,
            "fiber_percentage": 13.0,
            "weight_tonnes": 25.0,
            "temperature": 32.0,
            "nir_spectrum": [0.1] * 128,
            "variety": "Co-86032",
        }
        features = engineer_features(sample)
        assert "purity_proxy" in features
        assert "dry_matter" in features
        assert "brix_fiber_ratio" in features
        assert "ssi" in features  # NIR index

    def test_missing_nir_handled_gracefully(self):
        from app.ml.feature_engineering import engineer_features
        sample = {"brix": 16.0, "moisture": 75.0}
        features = engineer_features(sample)
        assert "brix" in features
        # NIR features should not appear (no spectrum provided)
        assert "ssi" not in features


class TestEnsembleModel:
    @pytest.fixture(scope="class")
    def trained_model(self, tmp_path_factory):
        """Train a small model for testing."""
        from app.ml.ensemble import EnsembleModel
        import os

        tmp = tmp_path_factory.mktemp("models")
        os.environ["MODEL_PATH"] = str(tmp)

        model = EnsembleModel()
        # Use small dataset for speed
        from app.ml.synthetic_data import generate_dataset
        from sklearn.model_selection import train_test_split

        X, y = generate_dataset(n_samples=500, seed=42)
        model.feature_names = list(X.columns)
        pipeline = model._build_pipeline()
        pipeline.fit(X, y)
        model.model = pipeline
        return model

    def test_predict_returns_three_values(self, trained_model):
        from app.ml.synthetic_data import generate_sample
        from app.ml.feature_engineering import engineer_features
        sample = generate_sample()
        features = engineer_features(sample)
        pol, conf, grade = trained_model.predict(features)
        assert isinstance(pol, float)
        assert 0.0 <= conf <= 1.0
        assert grade in ["A", "B", "C", "D", "R"]

    def test_pol_prediction_realistic(self, trained_model):
        from app.ml.synthetic_data import generate_sample
        from app.ml.feature_engineering import engineer_features
        rng = np.random.default_rng(42)
        for _ in range(10):
            sample = generate_sample(rng=rng)
            features = engineer_features(sample)
            pol, _, _ = trained_model.predict(features)
            assert 0.0 <= pol <= 30.0


class TestValidators:
    def test_valid_payload_passes(self):
        from app.utils.validators import validate_sensor_reading
        from app.models.schemas import SensorReading
        payload = SensorReading(
            truck_id="TRK-001",
            brix=18.0,
            moisture=72.0,
            nir_spectrum=[0.1] * 128,
        )
        # Should not raise
        validate_sensor_reading(payload)

    def test_no_measurements_fails(self):
        from app.utils.validators import validate_sensor_reading
        from app.models.schemas import SensorReading
        payload = SensorReading(truck_id="TRK-001")
        with pytest.raises(ValueError, match="At least one sensor measurement"):
            validate_sensor_reading(payload)

    def test_zero_nir_spectrum_fails(self):
        from app.utils.validators import validate_sensor_reading
        from app.models.schemas import SensorReading
        payload = SensorReading(
            truck_id="TRK-001",
            nir_spectrum=[0.0] * 128,
        )
        with pytest.raises(ValueError, match="all zeros"):
            validate_sensor_reading(payload)


class TestROIService:
    def test_roi_calculation_positive(self):
        from app.services.roi_service import ROIService
        from app.models.schemas import ROIInput
        service = ROIService()
        result = service.calculate(ROIInput(
            daily_trucks=100,
            avg_weight_tonnes=25.0,
            cane_price_per_tonne=45.0,
            days=365,
        ))
        assert result.total_roi > 0
        assert result.roi_percentage > 0
        assert result.payback_days > 0
        assert result.pol_accuracy_gain > 0

    def test_roi_accuracy_gain_correct(self):
        from app.services.roi_service import ROIService, CANEIQ_POL_MAE
        from app.models.schemas import ROIInput
        service = ROIService()
        inp = ROIInput(
            daily_trucks=50,
            avg_weight_tonnes=20.0,
            cane_price_per_tonne=50.0,
            baseline_pol_error=0.45,
            days=30,
        )
        result = service.calculate(inp)
        expected_gain = 0.45 - CANEIQ_POL_MAE
        assert abs(result.pol_accuracy_gain - expected_gain) < 0.001
