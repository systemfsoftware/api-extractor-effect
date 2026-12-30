import Base
import ./Core.bend as Core
import ./LAWS.bend as Laws
import ./ProofLemmas.bend as PL

def Laws.reach_seeds_included_holds(req):
  PL.reach_seeds_included_proof(req)

def Laws.reach_mentions_closed_holds(req):
  PL.reach_mentions_closed_proof(req)

def Laws.reach_indices_ordered_holds(req):
  PL.reach_indices_ordered_proof(req)

def Laws.reach_indices_in_bounds(req):
  PL.reach_indices_in_bounds_proof(req)

def Laws.trim_effective_mentions_at_or_above(req, idx, hGuard):
  PL.trim_effective_mentions_at_or_above_proof(req, idx, hGuard)

def Laws.trim_effective_mentions_below(req, idx, hGuard):
  PL.trim_effective_mentions_below_proof(req, idx, hGuard)

def Laws.trim_seeds_included_holds(req):
  PL.trim_seeds_included_proof(req)

def Laws.trim_mentions_closed_holds(req):
  PL.trim_mentions_closed_proof(req)

def Laws.trim_indices_ordered_holds(req):
  PL.trim_indices_ordered_proof(req)

def Laws.trim_indices_in_bounds(req):
  PL.trim_indices_in_bounds_proof(req)

def Laws.trim_out_of_bounds_mentions_empty(req, idx, hGuard):
  PL.trim_out_of_bounds_proof(req, idx, hGuard)
