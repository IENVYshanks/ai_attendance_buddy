from __future__ import annotations
from functools import lru_cache
import bcrypt
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine, RowMapping

from .config import get_settings


def hash_password(password: str) -> str:
    password_bytes = password.encode("utf-8")
    hashed_password = bcrypt.hashpw(password_bytes, bcrypt.gensalt())
    return hashed_password.decode("utf-8")


def hash_pass(password: str) -> str:
    return hash_password(password)


def verify_password(password: str, hashed_password: str) -> bool:
    password_bytes = password.encode("utf-8")
    hashed_password_bytes = hashed_password.encode("utf-8")
    return bcrypt.checkpw(password_bytes, hashed_password_bytes)


def check_pass(password: str, hashed_password: str) -> bool:
    return verify_password(password, hashed_password)


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    settings = get_settings()
    return create_engine(settings.DATABASE_URI, future=True)


def _row_to_dict(row: RowMapping | None) -> dict | None:
    if row is None:
        return None
    return dict(row)


def check_teacher_exists(username: str) -> bool:
    query = text(
        """
        SELECT 1
        FROM teachers
        WHERE username = :username
        LIMIT 1
        """
    )
    with get_engine().connect() as connection:
        result = connection.execute(query, {"username": username}).first()
    return result is not None


def create_teacher(username: str, password: str, name: str | None = None) -> dict:
    if check_teacher_exists(username):
        raise ValueError("Username already exists.")

    query = text(
        """
        INSERT INTO teachers (username, password, name)
        VALUES (:username, :password, :name)
        RETURNING teacher_id, username, name
        """
    )
    payload = {
        "username": username,
        "password": hash_password(password),
        "name": name,
    }

    with get_engine().begin() as connection:
        row = connection.execute(query, payload).mappings().first()

    teacher = _row_to_dict(row)
    if teacher is None:
        raise RuntimeError("Teacher could not be created.")
    return teacher


def teacher_login(username: str, password: str) -> dict | None:
    query = text(
        """
        SELECT teacher_id, username, password, name
        FROM teachers
        WHERE username = :username
        LIMIT 1
        """
    )
    with get_engine().connect() as connection:
        row = connection.execute(query, {"username": username}).mappings().first()

    teacher = _row_to_dict(row)
    if teacher is None:
        return None

    if check_pass(password, teacher["password"]):
        return teacher
    return None


def get_student(student_id: int) -> dict | None:
    query = text(
        """
        SELECT student_id, name, face_embeddings, voice_embeddings
        FROM students
        WHERE student_id = :student_id
        LIMIT 1
        """
    )
    with get_engine().connect() as connection:
        row = connection.execute(query, {"student_id": student_id}).mappings().first()
    return _row_to_dict(row)


def get_students():
    query = text(
        """
        SELECT student_id, name, face_embeddings, voice_embeddings
        FROM students
        ORDER BY student_id
        """
    )
    with get_engine().connect() as connection:
        rows = connection.execute(query).mappings().all()
    return [dict(row) for row in rows]


def create_student(
    name: str,
    face_embeddings: list[float] | None = None,
    voice_embeddings: list[float] | None = None,
) -> dict:
    query = text(
        """
        INSERT INTO students (name, face_embeddings, voice_embeddings)
        VALUES (:name, :face_embeddings, :voice_embeddings)
        RETURNING student_id, name, face_embeddings, voice_embeddings
        """
    )
    payload = {
        "name": name,
        "face_embeddings": face_embeddings,
        "voice_embeddings": voice_embeddings,
    }
    with get_engine().begin() as connection:
        row = connection.execute(query, payload).mappings().first()

    student = _row_to_dict(row)
    if student is None:
        raise RuntimeError("Student could not be created.")
    return student


def create_subject(
    subject_code: str,
    name: str | None = None,
    section: str | None = None,
    teacher_id: int | None = None,
) -> dict:
    query = text(
        """
        INSERT INTO subjects (subject_code, name, section, teacher_id)
        VALUES (:subject_code, :name, :section, :teacher_id)
        RETURNING subject_id, subject_code, name, section, teacher_id
        """
    )
    payload = {
        "subject_code": subject_code,
        "name": name or "unknown",
        "section": section or "N/A",
        "teacher_id": teacher_id,
    }
    with get_engine().begin() as connection:
        row = connection.execute(query, payload).mappings().first()

    subject = _row_to_dict(row)
    if subject is None:
        raise RuntimeError("Subject could not be created.")
    return subject


def get_subject(subject_id: int) -> dict | None:
    query = text(
        """
        SELECT subject_id, subject_code, name, section, teacher_id
        FROM subjects
        WHERE subject_id = :subject_id
        LIMIT 1
        """
    )
    with get_engine().connect() as connection:
        row = connection.execute(query, {"subject_id": subject_id}).mappings().first()
    return _row_to_dict(row)


def get_subject_by_code(subject_code: str) -> dict | None:
    query = text(
        """
        SELECT subject_id, subject_code, name, section, teacher_id
        FROM subjects
        WHERE subject_code = :subject_code
        LIMIT 1
        """
    )
    with get_engine().connect() as connection:
        row = connection.execute(query, {"subject_code": subject_code}).mappings().first()
    return _row_to_dict(row)


def get_teacher_subjects(teacher_id: int) -> list[dict]:
    query = text(
        """
        SELECT
            s.subject_id,
            s.subject_code,
            s.name,
            s.section,
            s.teacher_id,
            COUNT(DISTINCT ss.student_id) AS total_students,
            COUNT(DISTINCT al."timestamp") AS total_classes
        FROM subjects AS s
        LEFT JOIN subject_students AS ss ON ss.subject_id = s.subject_id
        LEFT JOIN attendance_logs AS al ON al.subject_id = s.subject_id
        WHERE s.teacher_id = :teacher_id
        GROUP BY s.subject_id, s.subject_code, s.name, s.section, s.teacher_id
        ORDER BY s.subject_id
        """
    )
    with get_engine().connect() as connection:
        rows = connection.execute(query, {"teacher_id": teacher_id}).mappings().all()
    return [dict(row) for row in rows]


def enroll_student_to_subject(student_id: int, subject_id: int) -> dict:
    query = text(
        """
        INSERT INTO subject_students (subject_id, student_id)
        VALUES (:subject_id, :student_id)
        ON CONFLICT (subject_id, student_id) DO NOTHING
        RETURNING subject_id, student_id
        """
    )
    payload = {"student_id": student_id, "subject_id": subject_id}
    with get_engine().begin() as connection:
        row = connection.execute(query, payload).mappings().first()

    if row is not None:
        return dict(row)
    return payload


def unenroll_student_to_subject(student_id: int, subject_id: int) -> bool:
    query = text(
        """
        DELETE FROM subject_students
        WHERE student_id = :student_id AND subject_id = :subject_id
        """
    )
    payload = {"student_id": student_id, "subject_id": subject_id}
    with get_engine().begin() as connection:
        result = connection.execute(query, payload)
    return result.rowcount > 0


def get_enrolled_students(subject_id: int) -> list[dict]:
    query = text(
        """
        SELECT
            st.student_id,
            st.name,
            st.face_embeddings,
            st.voice_embeddings
        FROM subject_students AS ss
        INNER JOIN students AS st ON st.student_id = ss.student_id
        WHERE ss.subject_id = :subject_id
        ORDER BY st.student_id
        """
    )
    with get_engine().connect() as connection:
        rows = connection.execute(query, {"subject_id": subject_id}).mappings().all()
    return [dict(row) for row in rows]


def get_student_subjects(student_id: int) -> list[dict]:
    query = text(
        """
        SELECT
            s.subject_id,
            s.subject_code,
            s.name,
            s.section,
            s.teacher_id
        FROM subject_students AS ss
        INNER JOIN subjects AS s ON s.subject_id = ss.subject_id
        WHERE ss.student_id = :student_id
        ORDER BY s.subject_id
        """
    )
    with get_engine().connect() as connection:
        rows = connection.execute(query, {"student_id": student_id}).mappings().all()
    return [dict(row) for row in rows]


def get_student_attendance(student_id: int) -> list[dict]:
    query = text(
        """
        SELECT
            al.id,
            al."timestamp",
            al.subject_id,
            al.student_id,
            al.is_present,
            s.subject_code,
            s.name AS subject_name,
            s.section
        FROM attendance_logs AS al
        INNER JOIN subjects AS s ON s.subject_id = al.subject_id
        WHERE al.student_id = :student_id
        ORDER BY al."timestamp" DESC, al.id DESC
        """
    )
    with get_engine().connect() as connection:
        rows = connection.execute(query, {"student_id": student_id}).mappings().all()
    return [dict(row) for row in rows]


def create_attendance(logs: list[dict]) -> list[dict]:
    if not logs:
        return []

    query = text(
        """
        INSERT INTO attendance_logs ("timestamp", subject_id, student_id, is_present)
        VALUES (COALESCE(:timestamp, NOW()), :subject_id, :student_id, :is_present)
        RETURNING id, "timestamp", subject_id, student_id, is_present
        """
    )
    normalized_logs = [
        {
            "timestamp": log.get("timestamp"),
            "subject_id": log["subject_id"],
            "student_id": log["student_id"],
            "is_present": log.get("is_present", True),
        }
        for log in logs
    ]
    with get_engine().begin() as connection:
        rows = connection.execute(query, normalized_logs).mappings().all()
    return [dict(row) for row in rows]


def get_attendance_for_teacher(teacher_id: int) -> list[dict]:
    query = text(
        """
        SELECT
            al.id,
            al."timestamp",
            al.subject_id,
            al.student_id,
            al.is_present,
            s.subject_code,
            s.name AS subject_name,
            s.section,
            st.name AS student_name
        FROM attendance_logs AS al
        INNER JOIN subjects AS s ON s.subject_id = al.subject_id
        INNER JOIN students AS st ON st.student_id = al.student_id
        WHERE s.teacher_id = :teacher_id
        ORDER BY al."timestamp" DESC, al.id DESC
        """
    )
    with get_engine().connect() as connection:
        rows = connection.execute(query, {"teacher_id": teacher_id}).mappings().all()
    return [dict(row) for row in rows]
