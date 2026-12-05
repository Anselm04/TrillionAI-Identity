/// Tracks the active account for UI cleanup only. It grants no access and
/// does not replace provider verification or server authorization.
class AccountPresentationBoundary {
  AccountPresentationBoundary(this._userId);

  String? _userId;

  bool observe(String? currentUserId) {
    if (_userId == currentUserId) return false;
    _userId = currentUserId;
    return true;
  }
}
