from fastapi import APIRouter, Depends

from app.core.security import get_current_user
from app.models.user import User

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.get("/me")
def get_my_profile(
    current_user: User = Depends(get_current_user),
):
    return {
        "id": current_user.id,
        "supabase_user_id": current_user.supabase_user_id,
        "email": current_user.email,
        "full_name": current_user.full_name,
        "role": current_user.role,
    }
