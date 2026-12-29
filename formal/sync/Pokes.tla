--------------------------------- MODULE Pokes ---------------------------------
(* One phone, one tab, and a friend outside the model who writes three times, so several   *)
(* pokes are on their way at once and arrive in every order. See Pokes.cfg.                 *)
EXTENDS SyncEngine

PKPhones == {"ana"}
PKTabs == {"ana1"}
PKPhoneOf == [t \in PKTabs |-> "ana"]
PKOpsOf == [p \in PKPhones |-> <<"created", "a1">>]
PKFriendOps == <<"f1", "f2", "f3">>
=============================================================================
