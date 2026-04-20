from __future__ import annotations

from functools import lru_cache

import dlib
import face_recognition_models
import numpy as np
from sklearn.svm import SVC

from src.db.db import (
    check_teacher_exists,
    create_attendance,
    create_student,
    create_subject,
    create_teacher,
    enroll_student_to_subject,
    get_attendance_for_teacher,
    get_enrolled_students,
    get_student,
    get_student_attendance,
    get_student_subjects,
    get_students,
    get_subject,
    get_subject_by_code,
    get_teacher_subjects,
    teacher_login,
    unenroll_student_to_subject,
)


@lru_cache(maxsize=1)
def load_dlib_models() -> tuple:
    detector = dlib.get_frontal_face_detector()
    shape_predictor = dlib.shape_predictor(
        face_recognition_models.pose_predictor_five_point_model_location()
    )
    face_encoder = dlib.face_recognition_model_v1(
        face_recognition_models.face_recognition_model_location()
    )
    return detector, shape_predictor, face_encoder


def get_face_embeddings(image_np: np.ndarray) -> list[np.ndarray]:
    detector, shape_predictor, face_encoder = load_dlib_models()
    faces = detector(image_np, 1)

    encodings: list[np.ndarray] = []
    for face in faces:
        shape = shape_predictor(image_np, face)
        face_descriptor = face_encoder.compute_face_descriptor(image_np, shape, 1)
        encodings.append(np.array(face_descriptor))
    return encodings


@lru_cache(maxsize=1)
def get_trained_model() -> dict | None:
    x_train: list[np.ndarray] = []
    y_train: list[int] = []

    for student in get_students():
        embedding = student.get("face_embeddings")
        if embedding:
            x_train.append(np.array(embedding))
            y_train.append(int(student["student_id"]))

    if not x_train:
        return None

    classifier = SVC(kernel="linear", probability=True, class_weight="balanced")
    if len(set(y_train)) >= 2:
        classifier.fit(x_train, y_train)

    return {"clf": classifier, "X": x_train, "y": y_train}


def train_classifier() -> bool:
    get_trained_model.cache_clear()
    return get_trained_model() is not None


def predict_attendance(class_image_np: np.ndarray) -> tuple[dict[int, bool], list[int], int]:
    encodings = get_face_embeddings(class_image_np)
    detected_students: dict[int, bool] = {}

    model_data = get_trained_model()
    if model_data is None:
        return detected_students, [], len(encodings)

    classifier = model_data["clf"]
    x_train = model_data["X"]
    y_train = model_data["y"]
    all_students = sorted(set(y_train))

    for encoding in encodings:
        if len(all_students) >= 2:
            predicted_id = int(classifier.predict([encoding])[0])
        else:
            predicted_id = int(all_students[0])

        student_embedding = x_train[y_train.index(predicted_id)]
        best_match_score = float(np.linalg.norm(student_embedding - encoding))
        resemblance_threshold = 0.6

        if best_match_score <= resemblance_threshold:
            detected_students[predicted_id] = True

    return detected_students, list(all_students), len(encodings)


def get_all_students() -> list[dict]:
    return get_students()


__all__ = [
    "check_teacher_exists",
    "create_attendance",
    "create_student",
    "create_subject",
    "create_teacher",
    "enroll_student_to_subject",
    "get_all_students",
    "get_attendance_for_teacher",
    "get_enrolled_students",
    "get_face_embeddings",
    "get_student",
    "get_student_attendance",
    "get_student_subjects",
    "get_students",
    "get_subject",
    "get_subject_by_code",
    "get_teacher_subjects",
    "get_trained_model",
    "load_dlib_models",
    "predict_attendance",
    "teacher_login",
    "train_classifier",
    "unenroll_student_to_subject",
]
