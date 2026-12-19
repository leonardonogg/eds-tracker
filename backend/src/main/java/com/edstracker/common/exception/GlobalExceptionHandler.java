package com.edstracker.common.exception;

import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@RestControllerAdvice
public class GlobalExceptionHandler {

	@ExceptionHandler(ResourceNotFoundException.class)
	public ProblemDetail handleResourceNotFound(ResourceNotFoundException ex) {
		return createProblemDetail(HttpStatus.NOT_FOUND, "Resource Not Found", ex.getMessage());
	}

	@ExceptionHandler(BadRequestException.class)
	public ProblemDetail handleBadRequest(BadRequestException ex) {
		return createProblemDetail(HttpStatus.BAD_REQUEST, "Bad Request", ex.getMessage());
	}

	@ExceptionHandler(ConflictException.class)
	public ProblemDetail handleConflict(ConflictException ex) {
		return createProblemDetail(HttpStatus.CONFLICT, "Conflict", ex.getMessage());
	}

	@ExceptionHandler(MethodArgumentNotValidException.class)
	public ProblemDetail handleValidation(MethodArgumentNotValidException ex) {
		ProblemDetail problemDetail = createProblemDetail(
				HttpStatus.BAD_REQUEST,
				"Validation Failed",
				"One or more fields have invalid values"
		);
		Map<String, String> errors = new LinkedHashMap<>();
		for (FieldError fieldError : ex.getBindingResult().getFieldErrors()) {
			String message = fieldError.getDefaultMessage() != null ? fieldError.getDefaultMessage() : "Invalid value";
			errors.merge(fieldError.getField(), message, (existing, added) -> existing + "; " + added);
		}
		problemDetail.setProperty("errors", errors);
		return problemDetail;
	}

	@ExceptionHandler(MethodArgumentTypeMismatchException.class)
	public ProblemDetail handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
		String name = ex.getName();
		String detail = (name != null && !name.isBlank())
				? "Invalid value for parameter '" + name + "'"
				: "Invalid request parameter";
		return createProblemDetail(HttpStatus.BAD_REQUEST, "Bad Request", detail);
	}

	@ExceptionHandler(HttpMessageNotReadableException.class)
	public ProblemDetail handleMessageNotReadable(HttpMessageNotReadableException ex) {
		return createProblemDetail(
				HttpStatus.BAD_REQUEST,
				"Bad Request",
				"Malformed request body or invalid field value"
		);
	}

	@ExceptionHandler(DataIntegrityViolationException.class)
	public ProblemDetail handleDataIntegrityViolation(DataIntegrityViolationException ex) {
		return createProblemDetail(
				HttpStatus.CONFLICT,
				"Conflict",
				"Operation conflicts with existing data"
		);
	}

	private ProblemDetail createProblemDetail(HttpStatus status, String title, String detail) {
		ProblemDetail problemDetail = ProblemDetail.forStatusAndDetail(status, detail);
		problemDetail.setTitle(title);
		return problemDetail;
	}

}
