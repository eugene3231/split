------------------------------ MODULE FullReload -------------------------------
(* Ana made the group, on a phone with no room for any of the confirmed log until something   *)
(* else frees it. One tab, which may reload at any point and lose what it held in memory. A   *)
(* friend's phone, outside the model, writes one op.                                          *)
EXTENDS SyncEngine

FRPhones == {"ana"}
FRTabs == {"ana1"}
FRPhoneOf == [t \in FRTabs |-> "ana"]
FROpsOf == [p \in FRPhones |-> <<"created", "a1">>]
FRFriendOps == <<"f1">>
=============================================================================
