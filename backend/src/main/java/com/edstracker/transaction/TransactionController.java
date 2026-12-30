package com.edstracker.transaction;

import java.net.URI;
import java.time.LocalDate;
import java.util.List;

import com.edstracker.common.dto.PageResponse;
import com.edstracker.transaction.dto.BulkDeleteTransactionsRequest;
import com.edstracker.transaction.dto.BulkOperationResponse;
import com.edstracker.transaction.dto.BulkUpdateCategoryRequest;
import com.edstracker.transaction.dto.TransactionFilter;
import com.edstracker.transaction.dto.TransactionRequest;
import com.edstracker.transaction.dto.TransactionResponse;
import com.edstracker.transaction.dto.TransactionSummaryResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.data.web.SortDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

@RestController
@RequestMapping("/api/transactions")
@Tag(name = "Transactions", description = "Manage financial transactions")
public class TransactionController {

	private final TransactionService transactionService;

	public TransactionController(TransactionService transactionService) {
		this.transactionService = transactionService;
	}

	@GetMapping
	public PageResponse<TransactionResponse> findAll(
			@RequestParam(required = false) Long accountId,
			@RequestParam(required = false) List<Long> accountIds,
			@RequestParam(required = false) Long categoryId,
			@RequestParam(required = false) Boolean uncategorized,
			@RequestParam(required = false) TransactionType type,
			@RequestParam(required = false) TransactionDirection direction,
			@RequestParam(required = false) LocalDate startDate,
			@RequestParam(required = false) LocalDate endDate,
			@RequestParam(required = false) String search,
			@ParameterObject
			@PageableDefault(size = 20)
			@SortDefault.SortDefaults({
					@SortDefault(sort = "transactionDate", direction = Sort.Direction.DESC),
					@SortDefault(sort = "id", direction = Sort.Direction.DESC)
			})
			Pageable pageable
	) {
		TransactionFilter filter = new TransactionFilter(
				accountId,
				accountIds,
				categoryId,
				uncategorized,
				type,
				direction,
				startDate,
				endDate,
				search
		);
		return transactionService.findAll(filter, pageable);
	}

	@GetMapping("/summary")
	public TransactionSummaryResponse summarize(
			@RequestParam(required = false) Long accountId,
			@RequestParam(required = false) List<Long> accountIds,
			@RequestParam(required = false) Long categoryId,
			@RequestParam(required = false) Boolean uncategorized,
			@RequestParam(required = false) TransactionType type,
			@RequestParam(required = false) TransactionDirection direction,
			@RequestParam(required = false) LocalDate startDate,
			@RequestParam(required = false) LocalDate endDate,
			@RequestParam(required = false) String search
	) {
		TransactionFilter filter = new TransactionFilter(
				accountId,
				accountIds,
				categoryId,
				uncategorized,
				type,
				direction,
				startDate,
				endDate,
				search
		);
		return transactionService.summarize(filter);
	}

	@GetMapping("/{id}")
	public TransactionResponse findById(@PathVariable Long id) {
		return transactionService.findById(id);
	}

	@PostMapping
	public ResponseEntity<TransactionResponse> create(@Valid @RequestBody TransactionRequest request) {
		TransactionResponse created = transactionService.create(request);
		URI location = ServletUriComponentsBuilder.fromCurrentRequest()
				.path("/{id}")
				.buildAndExpand(created.id())
				.toUri();
		return ResponseEntity.created(location).body(created);
	}

	@PutMapping("/{id}")
	public TransactionResponse update(@PathVariable Long id, @Valid @RequestBody TransactionRequest request) {
		return transactionService.update(id, request);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@PathVariable Long id) {
		transactionService.delete(id);
	}

	@PatchMapping("/bulk-category")
	public BulkOperationResponse bulkUpdateCategory(@Valid @RequestBody BulkUpdateCategoryRequest request) {
		return transactionService.bulkUpdateCategory(request);
	}

	@PostMapping("/bulk-delete")
	public BulkOperationResponse bulkDelete(@Valid @RequestBody BulkDeleteTransactionsRequest request) {
		return transactionService.bulkDelete(request);
	}

}
